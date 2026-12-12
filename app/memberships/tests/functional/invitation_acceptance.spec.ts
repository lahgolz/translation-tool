import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { mock } from 'node:test';

import { PasswordResetService } from '#auth/services/password_reset_service';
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

test.group('Invitation acceptance', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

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

		// oxlint-disable-next-line unbound-method -- Called with the invitation service instance below.
		const accept = InvitationService.prototype.accept;
		const revokeBeforeAccept = mock.method(
			InvitationService.prototype,
			'accept',
			async function (this: InvitationService, ...[token, recipient]: Parameters<InvitationService['accept']>) {
				const invitation = await Invitation.findByOrFail('token', token);
				await this.remove(invitation);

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
		const failGrant = mock.method(MembershipService.prototype, 'create', async () => {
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

		const membership = await membershipService.create(user, null, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});
		const staleInvitation = await Invitation.create({
			email: user.email,
			roleId: Number(viewerRole.id),
			token: 'stale-after-removal',
			expiresAt: DateTime.now().plus({ days: 1 }),
			invitedByUserId: inviter.id,
		});

		await membershipService.remove(membership);

		assert.isNull(await Invitation.findBy('id', staleInvitation.id));

		const result = await invitationService.accept(staleInvitation.token, user);
		assert.isFalse(result.success);
		assert.equal(!result.success && result.failure, 'not_found');
	});

	test('rejects accepting an already used invitation link a second time', async ({ client }) => {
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
	});
});

test.group('Concurrent invitation transitions', (group) => {
	group.each.setup(async () => testUtils.db().truncate());

	test('serializes competing global invitations and preserves the grant that wins acceptance', async ({ assert }) => {
		const viewerRole = await createViewerRole();
		const developerRole = await Acl.role().create({ slug: 'developer', title: 'Developer' });
		const user = await User.create({ email: 'competing-invitee@example.com', password: 'secret123' });
		const invitedBy = await UserFactory.create();
		const issued = await Promise.all(
			[viewerRole, developerRole].map(async (role) =>
				invitationService.create({
					email: user.email,
					project: null,
					grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
					invitedBy,
				}),
			),
		);
		const pending = await Invitation.query().where('email', user.email).whereNull('acceptedAt');
		assert.lengthOf(pending, 1);
		const [current] = pending;
		const [first, second] = issued;
		const displaced = first.token === current.token ? second : first;
		assert.isNull(await Invitation.findBy('id', displaced.id));

		// Older data can have two pending links for the same recipient and scope.
		const sibling = await Invitation.create({
			email: user.email,
			roleId: displaced.roleId,
			token: 'legacy-sibling',
			expiresAt: current.expiresAt,
			invitedByUserId: invitedBy.id,
		});
		const results = await Promise.all([
			invitationService.accept(current.token, user),
			invitationService.accept(sibling.token, user),
		]);

		const accepted = results.filter((result) => result.success);
		assert.lengthOf(accepted, 1);
		assert.deepInclude(results, { success: false, failure: 'already_member' });
		const membership = await Membership.query().where('userId', user.id).whereNull('projectId').firstOrFail();
		assert.equal(membership.roleId, accepted[0].invitation.roleId);
	});
});
