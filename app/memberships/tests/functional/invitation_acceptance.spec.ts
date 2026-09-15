import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';

import { ProjectFactory } from '#database/factories/project_factory';
import Invitation from '#memberships/models/invitation';
import Membership from '#memberships/models/membership';
import InvitationService from '#memberships/services/invitation_service';
import MembershipService from '#memberships/services/membership_service';
import User from '#users/models/user';

const invitationService = await app.container.make(InvitationService);
const membershipService = await app.container.make(MembershipService);

async function createViewerRole() {
	const permission = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
	const role = await Acl.role().create({ slug: 'viewer', title: 'Viewer' });

	await Acl.role(role).sync([permission.slug]);

	return role;
}

test.group('Invitation acceptance', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('shows a registration form for a new invited user', async ({ client }) => {
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'new-user@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await User.create({ email: 'inviter@example.com', password: 'secret123' }),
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
			invitedBy: await User.create({ email: 'inviter2@example.com', password: 'secret123' }),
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
			invitedBy: await User.create({ email: 'inviter3@example.com', password: 'secret123' }),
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
			invitedBy: await User.create({ email: 'inviter-wrong-account@example.com', password: 'secret123' }),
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
			invitedBy: await User.create({ email: 'inviter4@example.com', password: 'secret123' }),
		});

		const response = await client
			.post(`/invitations/${invitation.token}/accept`)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Brand New', password: 'secret123', password_confirmation: 'secret123' });

		response.assertHeader('location', '/projects');

		const user = await User.findByOrFail('email', 'brand-new@example.com');
		assert.equal(user.name, 'Brand New');

		await invitation.refresh();
		assert.isNotNull(invitation.acceptedAt);

		const projectsResponse = await client.get('/projects').loginAs(user);
		projectsResponse.assertStatus(200);
	});

	test('logs in an existing user and accepts a project invitation', async ({ client, assert }) => {
		const role = await createViewerRole();
		const project = await ProjectFactory.create();
		const existingUser = await User.create({ email: 'project-invitee@example.com', password: 'secret123' });
		const invitation = await invitationService.create({
			email: 'project-invitee@example.com',
			project,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await User.create({ email: 'inviter5@example.com', password: 'secret123' }),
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

		response.assertHeader('location', `/projects/${project.slug}`);

		await invitation.refresh();
		assert.isNotNull(invitation.acceptedAt);

		void existingUser;
	});

	test('atomically consumes an invitation only once', async ({ assert }) => {
		const role = await createViewerRole();
		const user = await User.create({ email: 'concurrent-invitee@example.com', password: 'secret123' });
		const invitation = await invitationService.create({
			email: user.email,
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await User.create({ email: 'inviter-concurrent@example.com', password: 'secret123' }),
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
		const inviter = await User.create({ email: 'inviter-stale@example.com', password: 'secret123' });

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
		const inviter = await User.create({ email: 'inviter-revoke@example.com', password: 'secret123' });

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

		assert.isNull(await Invitation.find(staleInvitation.id));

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
			invitedBy: await User.create({ email: 'inviter6@example.com', password: 'secret123' }),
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
