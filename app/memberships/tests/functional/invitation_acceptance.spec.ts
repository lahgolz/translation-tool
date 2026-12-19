import app from '@adonisjs/core/services/app';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { mock } from 'node:test';

import { PasswordResetService } from '#auth/services/password_reset_service';
import DomainEvent from '#common/models/domain_event';
import { DomainEventService } from '#common/services/domain_event_service';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createViewerRole } from '#test-helpers/roles';
import User from '#users/models/user';

import Invitation from '../../models/invitation.ts';
import Membership from '../../models/membership.ts';
import { InvitationService } from '../../services/invitation_service.ts';
import { MembershipService } from '../../services/membership_service.ts';

const invitationService = await app.container.make(InvitationService);
const membershipService = await app.container.make(MembershipService);
const passwordResetService = await app.container.make(PasswordResetService);

test.group('Invitation acceptance', () => {
	test('shows a registration form for a new invited user', async ({ client }) => {
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'new-user@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const response = await client.get(`/invitations/${invitation.token}`).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('invitations/show');
		response.assertInertiaPropsContains({ email: 'new-user@example.com', mode: 'register' });
	});

	test('shows a login form for an existing invited user', async ({ client }) => {
		const role = await createViewerRole();

		await User.create({ email: 'existing@example.com', password: 'secret123' });

		const invitation = await invitationService.create({
			email: 'existing@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const response = await client.get(`/invitations/${invitation.token}`).withInertia();

		response.assertInertiaPropsContains({ email: 'existing@example.com', mode: 'login' });
	});

	test('requires login when an account appears after the registration form was opened', async ({ client, assert }) => {
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: '  First.Last+Team@GMAIL.com ',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});
		const path = `/invitations/${invitation.token}`;
		const registration = await client.get(path).withInertia();

		registration.assertInertiaPropsContains({ mode: 'register', email: 'first.last+team@gmail.com' });

		const user = await User.create({ email: ' FIRST.LAST+TEAM@GMAIL.COM ', password: 'secret123' });
		const stale = await client.post(`${path}/accept`).redirects(0).withCsrfToken().form({
			mode: 'register',
			name: 'Existing Account',
			password: 'secret123',
			password_confirmation: 'secret123',
		});

		stale.assertHeader('location', path);
		stale.assertFlashMessage('error', 'An account already exists for this invitation. Sign in to accept it.');
		stale.assertSessionMissing('auth_web');

		await invitation.refresh();

		assert.isTrue(invitation.isPending);
		assert.isNull(await membershipService.findFor(user, null));

		const login = await client.get(path).withInertia();

		login.assertInertiaPropsContains({ mode: 'login' });

		const accepted = await client.post(`${path}/accept`).redirects(0).withCsrfToken().form({
			mode: 'login',
			password: 'secret123',
		});

		accepted.assertSession('auth_web', user.id);
		assert.isNotNull(await membershipService.findFor(user, null));
	});

	test('shows a confirm view when already logged in as the invited email', async ({ client }) => {
		const role = await createViewerRole();
		const user = await User.create({ email: 'already-in@example.com', password: 'secret123' });
		const invitation = await invitationService.create({
			email: 'already-in@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const response = await client.get(`/invitations/${invitation.token}`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ mode: 'confirm' });
	});

	test('does not log out a user who opens an invitation for another account', async ({ client }) => {
		const role = await createViewerRole();
		const signedInUser = await User.create({ email: 'signed-in@example.com', password: 'secret123' });
		const invitation = await invitationService.create({
			email: 'someone-else@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const response = await client.get(`/invitations/${invitation.token}`).loginAs(signedInUser).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('invitations/invalid');
		response.assertInertiaPropsContains({ message: 'This invitation was sent to a different email address.' });
		response.assertSession('auth_web', signedInUser.id);
	});

	test('shows the invalid page for an unknown token', async ({ client }) => {
		const response = await client.get('/invitations/does-not-exist').withInertia();

		response.assertInertiaComponent('invitations/invalid');
	});

	test('shows the invalid page for an expired invitation', async ({ client }) => {
		const role = await createViewerRole();
		const invitation = await Invitation.create({
			email: 'expired@example.com',
			roleId: Number(role.id),
			token: 'expired-token',
			expiresAt: DateTime.now().minus({ days: 1 }),
		});

		const response = await client.get(`/invitations/${invitation.token}`).withInertia();

		response.assertInertiaPropsContains({ message: 'This invitation link has expired.' });
	});

	test('shows the invalid page for an already accepted invitation', async ({ client }) => {
		const role = await createViewerRole();
		const invitation = await Invitation.create({
			email: 'used@example.com',
			roleId: Number(role.id),
			token: 'used-token',
			expiresAt: DateTime.now().plus({ days: 1 }),
			acceptedAt: DateTime.now(),
		});

		const response = await client.get(`/invitations/${invitation.token}`).withInertia();

		response.assertInertiaPropsContains({ message: 'This invitation has already been used.' });
	});

	test('registers a new user and accepts a global invitation', async ({ client, assert }) => {
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'brand-new@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const response = await client
			.post(`/invitations/${invitation.token}/accept`)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Brand New', password: 'secret123', password_confirmation: 'secret123' });

		response.assertHeader('location', '/projects');

		const user = await User.findByOrFail('email', 'brand-new@example.com');

		assert.equal(user.name, 'Brand New');
		response.assertSession('auth_web', user.id);
		response.assertSession('authVersion', user.authVersion);

		await invitation.refresh();

		assert.isNotNull(invitation.acceptedAt);

		const projectsResponse = await client.get('/projects').withSession(response.session());

		projectsResponse.assertStatus(200);
	});

	test('logs in an existing user and accepts a project invitation', async ({ client, assert }) => {
		const role = await createViewerRole();
		const project = await ProjectFactory.create();

		const user = await User.create({ email: 'project-invitee@example.com', password: 'secret123' });

		const invitation = await invitationService.create({
			email: 'project-invitee@example.com',
			project,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const wrongPasswordResponse = await client
			.post(`/invitations/${invitation.token}/accept`)
			.redirects(0)
			.withCsrfToken()
			.form({ password: 'wrong-password' });

		wrongPasswordResponse.assertStatus(302);
		wrongPasswordResponse.assertFlashMessage('error', 'Invalid email or password');

		await invitation.refresh();

		assert.isNull(invitation.acceptedAt);

		const response = await client
			.post(`/invitations/${invitation.token}/accept`)
			.redirects(0)
			.withCsrfToken()
			.form({ password: 'secret123' });

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertSession('auth_web', user.id);
		response.assertSession('authVersion', user.authVersion);

		await invitation.refresh();

		assert.isNotNull(invitation.acceptedAt);

		const resetToken = await passwordResetService.generateFor(user);

		assert.isTrue(await passwordResetService.resetPassword(resetToken, 'new-password'));

		const stale = await client.get('/projects').redirects(0).withSession(response.session());

		stale.assertHeader('location', '/login');
		stale.assertSessionMissing('auth_web');
	});

	test('limits invited sign-in without consuming the invitation or blocking regular sign-in', async ({
		client,
		assert,
	}) => {
		const role = await createViewerRole();
		const user = await User.create({ email: 'limited-invitee@example.com', password: 'secret123' });
		const invitation = await invitationService.create({
			email: user.email,
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});
		const inviteUrl = `/invitations/${invitation.token}/accept`;

		for (let attempt = 0; attempt < 5; attempt += 1) {
			await client.post(inviteUrl).redirects(0).withCsrfToken().form({ password: 'wrong-password' });
		}

		const blocked = await client.post(inviteUrl).redirects(0).withCsrfToken().form({ password: 'secret123' });

		blocked.assertFlashMessage('error', 'Invalid email or password');
		blocked.assertSessionMissing('auth_web');

		await invitation.refresh();

		assert.isTrue(invitation.isPending);
		assert.isNull(await membershipService.findFor(user, null));

		const regular = await client
			.post('/login')
			.redirects(0)
			.withCsrfToken()
			.form({ email: user.email, password: 'secret123' });

		regular.assertSession('auth_web', user.id);
	});

	test('leaves guests signed out and creates no account when a link is revoked during submission', async ({
		assert,
		client,
		cleanup,
	}) => {
		const role = await createViewerRole();
		const inviter = await UserFactory.create();
		const existingUser = await User.create({ email: 'existing-guest@example.com', password: 'secret123' });
		const newEmail = 'new-guest@example.com';
		const attempts = [
			{ email: newEmail, form: { name: 'New Guest', password: 'secret123', password_confirmation: 'secret123' } },
			{ email: existingUser.email, form: { password: 'secret123' } },
		];

		// oxlint-disable-next-line unbound-method
		const accept = MembershipService.prototype.acceptInvitation;
		const revokeBeforeAccept = mock.method(
			MembershipService.prototype,
			'acceptInvitation',
			async function (
				this: MembershipService,
				...[token, recipient]: Parameters<MembershipService['acceptInvitation']>
			) {
				const invitation = await Invitation.findByOrFail('token', token);

				await this.removeInvitation(invitation, inviter);

				return accept.call(this, token, recipient);
			},
		);

		cleanup(() => revokeBeforeAccept.mock.restore());

		for (const attempt of attempts) {
			const invitation = await invitationService.create({
				email: attempt.email,
				project: null,
				grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
				invitedBy: inviter,
			});

			const response = await client
				.post(`/invitations/${invitation.token}/accept`)
				.redirects(0)
				.withCsrfToken()
				.form(attempt.form);

			response.assertFlashMessage('error', 'This invitation link is invalid.');
			response.assertSessionMissing('auth_web');
		}

		assert.isNull(await User.findBy('email', newEmail));
		assert.isNull(await membershipService.findFor(existingUser, null));
	});

	test('rolls back both registration and token consumption when the grant write fails', async ({ assert, cleanup }) => {
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'failed-grant@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});
		const failGrant = mock.method(Membership, 'create', async () => {
			throw new Error('Membership write failed');
		});

		cleanup(() => failGrant.mock.restore());

		await assert.rejects(
			async () => invitationService.accept(invitation.token, { name: 'New Guest', password: 'secret123' }),
			/Membership write failed/,
		);
		assert.isNull(await User.findBy('email', invitation.email));

		await invitation.refresh();

		assert.isTrue(invitation.isPending);
	});

	test('atomically consumes an invitation only once', async ({ assert }) => {
		const role = await createViewerRole();
		const user = await User.create({ email: 'concurrent-invitee@example.com', password: 'secret123' });
		const invitation = await invitationService.create({
			email: user.email,
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		const results = await Promise.all([
			invitationService.accept(invitation.token, user),
			invitationService.accept(invitation.token, user),
		]);

		assert.lengthOf(
			results.filter((result) => result.success),
			1,
		);
		assert.lengthOf(
			results.filter((result) => !result.success && result.failure === 'accepted'),
			1,
		);

		const memberships = await Membership.query().where('userId', user.id).whereNull('projectId');

		assert.lengthOf(memberships, 1);
	});

	test('rejects accepting a stale sibling invitation once the recipient already has access', async ({ assert }) => {
		const viewerRole = await createViewerRole();
		const developerRole = await Acl.role().create({ slug: 'developer', title: 'Developer' });
		const user = await User.create({ email: 'stale-sibling@example.com', password: 'secret123' });
		const inviter = await UserFactory.create();

		const lowInvitation = await Invitation.create({
			email: user.email,
			roleId: Number(viewerRole.id),
			token: 'low-token',
			expiresAt: DateTime.now().plus({ days: 1 }),
			invitedByUserId: inviter.id,
		});
		const highInvitation = await Invitation.create({
			email: user.email,
			roleId: Number(developerRole.id),
			token: 'high-token',
			expiresAt: DateTime.now().plus({ days: 1 }),
			invitedByUserId: inviter.id,
		});

		const firstResult = await invitationService.accept(lowInvitation.token, user);

		assert.isTrue(firstResult.success);

		const secondResult = await invitationService.accept(highInvitation.token, user);

		assert.isFalse(secondResult.success);
		assert.equal(!secondResult.success && secondResult.failure, 'already_member');

		const membership = await Membership.query().where('userId', user.id).whereNull('projectId').firstOrFail();

		assert.equal(String(membership.roleId), String(viewerRole.id));
	});

	test('revokes a pending invitation when its membership is removed, blocking stale-invite restoration', async ({
		assert,
	}) => {
		const viewerRole = await createViewerRole();
		const user = await User.create({ email: 'revoked-then-invited@example.com', password: 'secret123' });
		const inviter = await UserFactory.create();

		const membership = await membershipService.create({
			user,
			project: null,
			grant: {
				roleId: Number(viewerRole.id),
				permissionIds: [],
				languages: [],
			},
		});
		const staleInvitation = await Invitation.create({
			email: user.email,
			roleId: Number(viewerRole.id),
			token: 'stale-after-removal',
			expiresAt: DateTime.now().plus({ days: 1 }),
			invitedByUserId: inviter.id,
		});

		await membershipService.remove(membership, inviter);

		assert.isNull(await Invitation.findBy('id', staleInvitation.id));

		const event = await DomainEvent.query()
			.where('eventType', 'membership.invitation_revoked')
			.where('entityId', staleInvitation.id)
			.firstOrFail();

		assert.equal(event.actorId, inviter.id);
		assert.deepInclude(event.metadata, { reason: 'membership_removed', recipientUserId: user.id });

		const result = await invitationService.accept(staleInvitation.token, user);

		assert.isFalse(result.success);
		assert.equal(!result.success && result.failure, 'not_found');
	});

	test('rejects accepting an already used invitation link a second time', async ({ client, assert }) => {
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'once-only@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		await client
			.post(`/invitations/${invitation.token}/accept`)
			.withCsrfToken()
			.form({ name: 'Once Only', password: 'secret123', password_confirmation: 'secret123' });

		const response = await client
			.post(`/invitations/${invitation.token}/accept`)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Once Only', password: 'secret123', password_confirmation: 'secret123' });

		response.assertHeader('location', `/invitations/${invitation.token}`);
		response.assertFlashMessage('error', 'This invitation has already been used.');

		const account = await User.findByOrFail('email', invitation.email);
		const membership = await Membership.findByOrFail('userId', account.id);
		const events = await DomainEvent.query().where('eventType', 'membership.accepted');

		assert.lengthOf(events, 1);
		assert.equal(events[0].entityId, membership.id);
		assert.equal(events[0].actorId, account.id);
		assert.isNull(events[0].projectId);
		assert.deepInclude(events[0].metadata, {
			invitationId: invitation.id,
			userId: account.id,
			email: invitation.email,
		});
		assert.notInclude(JSON.stringify(events), invitation.token);
	});
	test('rolls back invitation acceptance when recording the domain event fails', async ({ assert, cleanup }) => {
		const role = await createViewerRole();
		const inviter = await UserFactory.create();
		const invitation = await invitationService.create({
			email: 'rollback-acceptance@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: inviter,
		});

		// oxlint-disable-next-line unbound-method
		const record = DomainEventService.prototype.record;
		const failEvent = mock.method(
			DomainEventService.prototype,
			'record',
			async function (this: DomainEventService, ...[input, transaction]: Parameters<DomainEventService['record']>) {
				await record.call(this, input, transaction);

				throw new Error('Audit recording failed');
			},
		);

		cleanup(() => failEvent.mock.restore());

		await assert.rejects(
			async () =>
				invitationService.accept(invitation.token, {
					name: 'Rollback Member',
					password: 'secret123',
				}),
			/Audit recording failed/,
		);

		await invitation.refresh();

		assert.isTrue(invitation.isPending);
		assert.isNull(await User.findBy('email', invitation.email));
		assert.isEmpty(await DomainEvent.query().where('eventType', 'membership.accepted'));
	});
});
