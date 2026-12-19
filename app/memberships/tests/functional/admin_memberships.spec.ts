import app from '@adonisjs/core/services/app';
import mail from '@adonisjs/mail/services/main';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { mock } from 'node:test';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createUserWithGrants } from '#test-helpers/grants';
import { createRole } from '#test-helpers/roles';

import InvitationNotification from '../../mails/invitation_notification.ts';
import Invitation from '../../models/invitation.ts';
import Membership from '../../models/membership.ts';
import { InvitationService } from '../../services/invitation_service.ts';
import { MembershipService } from '../../services/membership_service.ts';

const invitationService = await app.container.make(InvitationService);
const membershipService = await app.container.make(MembershipService);

async function createManager() {
	return createUserWithGrants(['members.manage']);
}

test.group('Admin memberships', () => {
	test('lists global members and pending invitations without their links', async ({ client, assert }) => {
		const manager = await createManager();
		const otherUser = await UserFactory.create();
		const role = await createRole('viewer', 'Viewer');

		const membership = await membershipService.create({
			user: otherUser,
			project: null,
			grant: {
				roleId: Number(role.id),
				permissionIds: [],
				languages: [],
			},
		});
		const invitation = await invitationService.create({
			email: 'invitee@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});

		const response = await client.get('/admin').loginAs(manager).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('admin/index');
		response.assertInertiaPropsContains({
			memberships: [{ id: membership.id, isGlobal: true, role: { slug: 'viewer' } }],
			invitations: [{ id: invitation.id, email: 'invitee@example.com', isGlobal: true }],
		});
		assert.notInclude(JSON.stringify(response.inertiaProps), invitation.token);
		assert.notProperty(response.inertiaProps.invitations[0], 'url');
	});

	test('enforces one global membership per user', async ({ assert }) => {
		const user = await UserFactory.create();

		await Membership.create({ userId: user.id, projectId: null });

		await assert.rejects(async () => Membership.create({ userId: user.id, projectId: null }));
	});

	test('rejects a user without the members.manage permission from viewing the admin page', async ({ client }) => {
		const user = await UserFactory.create();

		const response = await client.get('/admin').loginAs(user).redirects(0);

		response.assertStatus(302);
		response.assertHeader('location', '/projects');
	});

	test('invites a user globally with a role', async ({ client, assert }) => {
		const manager = await createManager();
		const role = await createRole('developer', 'Developer');

		const response = await client
			.post('/admin/invitations')
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'dev@example.com', delivery: 'link', mode: 'role', roleId: String(role.id) });

		response.assertStatus(302);

		const invitation = await Invitation.findByOrFail('email', 'dev@example.com');

		assert.isNull(invitation.projectId);
		assert.equal(String(invitation.roleId), String(role.id));
	});

	test('invites a user globally with custom permissions', async ({ client, assert }) => {
		const manager = await createManager();
		const projectView = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
		const managerMembership = await Membership.query().where('userId', manager.id).whereNull('projectId').firstOrFail();

		await managerMembership.related('permissions').sync([Number(projectView.id)], false);

		await client
			.post('/admin/invitations')
			.loginAs(manager)
			.withCsrfToken()
			.form({ email: 'custom@example.com', delivery: 'link', mode: 'permissions', 'permissions[]': ['project.view'] });

		const invitation = await Invitation.query()
			.where('email', 'custom@example.com')
			.preload('permissions')
			.firstOrFail();

		assert.isNull(invitation.roleId);
		assert.sameMembers(
			invitation.permissions.map((permission) => permission.slug),
			['project.view'],
		);
	});

	test('ignores language selections on a global invite', async ({ client, assert }) => {
		const manager = await createManager();
		const role = await createRole('translator', 'Translator');

		await client
			.post('/admin/invitations')
			.loginAs(manager)
			.withCsrfToken()
			.form({
				email: 'translator@example.com',
				delivery: 'link',
				mode: 'role',
				roleId: String(role.id),
				'languages[]': ['fr'],
			});

		const invitation = await Invitation.query()
			.where('email', 'translator@example.com')
			.preload('languages')
			.firstOrFail();

		assert.lengthOf(invitation.languages, 0);
	});

	test('sends an invitation email when delivery is email', async ({ client, assert }) => {
		using fake = mail.fake();
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');

		const response = await client
			.post('/admin/invitations')
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'emailed@example.com', delivery: 'email', mode: 'role', roleId: String(role.id) });

		fake.mails.assertQueued(InvitationNotification, ({ message }) => message.hasTo('emailed@example.com'));

		const invitation = await Invitation.findByOrFail('email', 'emailed@example.com');

		assert.isString(invitation.token);
		response.assertFlashMessage('success', 'Invitation email queued');
		response.assertFlashMessage('invitationDelivery', { invitationId: invitation.id, status: 'queued' });
	});

	test('returns the exact replacement link for a normalized email without queuing mail', async ({ client, assert }) => {
		using fake = mail.fake();
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');
		const original = await invitationService.create({
			email: 'linked@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});

		const response = await client
			.post('/admin/invitations')
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'Linked@EXAMPLE.com', delivery: 'link', mode: 'role', roleId: String(role.id) });

		const replacement = await Invitation.findByOrFail('email', original.email);

		assert.notEqual(replacement.token, original.token);
		assert.isNull(await Invitation.findBy('id', original.id));
		response.assertFlashMessage('invitationDelivery', {
			invitationId: replacement.id,
			status: 'link',
			url: invitationService.linkFor(replacement),
		});
		fake.mails.assertNoneQueued();
	});

	test('rejects an invite without a role or specific permissions', async ({ client }) => {
		const manager = await createManager();

		const response = await client
			.post('/admin/invitations')
			.loginAs(manager)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/admin')
			.json({ email: 'incomplete@example.com', delivery: 'link' });

		response.assertInertiaPropsContains({
			errors: { mode: 'The mode field must be defined' },
		});
	});

	test('rejects inviting a user who is already a member of all projects', async ({ client }) => {
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');
		const existingMember = await UserFactory.create();

		await membershipService.create({
			user: existingMember,
			project: null,
			grant: {
				roleId: Number(role.id),
				permissionIds: [],
				languages: [],
			},
		});

		const response = await client
			.post('/admin/invitations')
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: existingMember.email, delivery: 'link', mode: 'role', roleId: String(role.id) });

		response.assertStatus(302);
		response.assertFlashMessage('error', 'This person is already a member of all projects');
	});

	test('rejects inviting a user without the members.manage permission', async ({ client }) => {
		const user = await UserFactory.create();
		const role = await createRole('viewer', 'Viewer');

		const response = await client
			.post('/admin/invitations')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'blocked@example.com', delivery: 'link', mode: 'role', roleId: String(role.id) });

		response.assertHeader('location', '/projects');
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('preserves the link and grant after queueing fails and retries the same invitation', async ({
		client,
		assert,
	}) => {
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');
		const email = 'resend@example.com';
		const failure = mock.method(mail, 'sendLater', async () => {
			throw new Error('Queue unavailable');
		});

		try {
			const response = await client
				.post('/admin/invitations')
				.loginAs(manager)
				.redirects(0)
				.withCsrfToken()
				.form({ email, delivery: 'email', mode: 'role', roleId: String(role.id) });

			const invitation = await Invitation.findByOrFail('email', email);

			response.assertFlashMessage(
				'error',
				'Invitation created, but the email could not be queued. Copy the link or retry.',
			);
			response.assertFlashMessage('invitationDelivery', {
				invitationId: invitation.id,
				status: 'queue_failed',
				url: invitationService.linkFor(invitation),
			});
			assert.isTrue(invitation.isPending);
		} finally {
			failure.mock.restore();
		}

		using fake = mail.fake();
		const invitation = await Invitation.findByOrFail('email', email);
		const { expiresAt, token, projectId, roleId } = invitation;
		const url = invitationService.linkFor(invitation);

		const retry = await client
			.post(`/admin/invitations/${invitation.id}/resend`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken();

		retry.assertFlashMessage('success', 'Invitation email queued');
		fake.mails.assertQueued(
			InvitationNotification,
			(notification) => notification.invitationUrl === url && notification.message.hasTo(email),
		);

		await invitation.refresh();

		assert.deepInclude(invitation, { token, projectId, roleId });
		assert.equal(invitation.expiresAt.toMillis(), expiresAt.toMillis());
	});

	test('returns an active invitation link only through the authorized copy action', async ({ client, assert }) => {
		const manager = await createManager();
		const viewer = await createRole('viewer', 'Viewer');
		const invitation = await invitationService.create({
			email: 'copy@example.com',
			project: null,
			grant: { roleId: Number(viewer.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});
		const url = `/admin/invitations/${invitation.id}/link`;

		const copied = await client.get(url).loginAs(manager).header('Accept', 'application/json');

		copied.assertStatus(200);
		copied.assertHeader('cache-control', 'no-store');
		copied.assertBody({ url: invitationService.linkFor(invitation) });

		const guest = await client.get(url).redirects(0);
		const unauthorized = await client
			.get(url)
			.loginAs(await UserFactory.create())
			.redirects(0);

		guest.assertHeader('location', '/login');
		unauthorized.assertStatus(302);
		assert.notInclude(JSON.stringify(unauthorized.body()), invitation.token);

		invitation.expiresAt = DateTime.now().minus({ days: 1 });

		await invitation.save();

		const expired = await client.get(url).loginAs(manager).header('Accept', 'application/json');

		expired.assertStatus(410);
		expired.assertHeader('cache-control', 'no-store');
		assert.notProperty(expired.body(), 'url');

		invitation.expiresAt = DateTime.now().plus({ days: 1 });
		invitation.acceptedAt = DateTime.now();

		await invitation.save();

		const accepted = await client.get(url).loginAs(manager).header('Accept', 'application/json');

		accepted.assertStatus(410);
		assert.notProperty(accepted.body(), 'url');

		await invitation.delete();

		const revoked = await client.get(url).loginAs(manager).header('Accept', 'application/json');

		revoked.assertStatus(404);
		assert.notInclude(JSON.stringify(revoked.body()), invitation.token);
	});

	test('preserves provider-specific aliases when issuing invitations', async ({ client, assert }) => {
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');

		for (const email of [' First.Last+Team@GMAIL.COM ', 'firstlast@gmail.com']) {
			const response = await client
				.post('/admin/invitations')
				.loginAs(manager)
				.redirects(0)
				.withCsrfToken()
				.form({
					email,
					delivery: 'link',
					mode: 'role',
					roleId: String(role.id),
				});

			response.assertFlashMessage('success', 'Invitation created. Copy the link to share it.');
		}

		const issued = await Invitation.query().orderBy('email');

		assert.sameMembers(
			issued.map(({ email }) => email),
			['first.last+team@gmail.com', 'firstlast@gmail.com'],
		);
	});

	test('refuses to queue email for an expired or accepted invitation', async ({ client }) => {
		using fake = mail.fake();
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');
		const expired = await Invitation.create({
			email: 'expired@example.com',
			roleId: Number(role.id),
			token: 'expired',
			expiresAt: DateTime.now().minus({ days: 1 }),
		});
		const accepted = await Invitation.create({
			email: 'accepted@example.com',
			roleId: Number(role.id),
			token: 'accepted',
			expiresAt: DateTime.now().plus({ days: 1 }),
			acceptedAt: DateTime.now(),
		});

		for (const invitation of [expired, accepted]) {
			const response = await client
				.post(`/admin/invitations/${invitation.id}/resend`)
				.loginAs(manager)
				.redirects(0)
				.withCsrfToken();

			response.assertFlashMessage('error', 'This invitation link is no longer active.');
		}

		fake.mails.assertNoneQueued();
	});

	test('removes a pending invitation', async ({ client, assert }) => {
		const manager = await createManager();
		const role = await createRole('viewer', 'Viewer');
		const invitation = await invitationService.create({
			email: 'revoked@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});

		const response = await client
			.delete(`/admin/invitations/${invitation.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken();

		response.assertStatus(302);

		const found = await invitationService.findByToken(invitation.token);

		assert.isNull(found);
	});

	test("updates a member's role", async ({ client, assert }) => {
		const manager = await createManager();
		const viewerRole = await createRole('viewer', 'Viewer');
		const developerRole = await createRole('developer', 'Developer');
		const member = await UserFactory.create();
		const membership = await membershipService.create({
			user: member,
			project: null,
			grant: {
				roleId: Number(viewerRole.id),
				permissionIds: [],
				languages: [],
			},
		});

		const response = await client
			.put(`/admin/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'role', roleId: String(developerRole.id) });

		response.assertStatus(302);

		await membership.refresh();

		assert.equal(String(membership.roleId), String(developerRole.id));
	});

	test('switches a member from a role to custom permissions', async ({ client, assert }) => {
		const manager = await createManager();
		const viewerRole = await createRole('viewer', 'Viewer');
		const member = await UserFactory.create();
		const membership = await membershipService.create({
			user: member,
			project: null,
			grant: {
				roleId: Number(viewerRole.id),
				permissionIds: [],
				languages: [],
			},
		});

		await client
			.put(`/admin/memberships/${membership.id}`)
			.loginAs(manager)
			.withCsrfToken()
			.form({ mode: 'permissions', 'permissions[]': ['members.manage'] });

		await membership.refresh();
		await membership.load('permissions');

		assert.isNull(membership.roleId);
		assert.sameMembers(
			membership.permissions.map((permission) => permission.slug),
			['members.manage'],
		);
	});

	test('rejects granting a permission the manager does not hold themselves', async ({ client, assert }) => {
		const manager = await createManager();
		const viewerRole = await createRole('viewer', 'Viewer');
		const member = await UserFactory.create();
		const membership = await membershipService.create({
			user: member,
			project: null,
			grant: {
				roleId: Number(viewerRole.id),
				permissionIds: [],
				languages: [],
			},
		});

		await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const response = await client
			.put(`/admin/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'permissions', 'permissions[]': ['project.manage'] });

		response.assertStatus(302);
		response.assertFlashMessage('error', 'You cannot grant permissions you do not have');

		await membership.refresh();

		assert.equal(String(membership.roleId), String(viewerRole.id));
	});

	test('rejects a manager escalating their own membership above their ceiling', async ({ client, assert }) => {
		const manager = await createManager();
		const membership = await Membership.query().where('userId', manager.id).whereNull('projectId').firstOrFail();

		await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const response = await client
			.put(`/admin/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'permissions', 'permissions[]': ['members.manage', 'project.manage'] });

		response.assertStatus(302);
		response.assertFlashMessage('error', 'You cannot grant permissions you do not have');

		await membership.refresh();
		await membership.load('permissions');

		assert.sameMembers(
			membership.permissions.map((permission) => permission.slug),
			['members.manage'],
		);
	});

	test('removes a membership', async ({ client, assert }) => {
		const manager = await createManager();
		const viewerRole = await createRole('viewer', 'Viewer');
		const member = await UserFactory.create();
		const membership = await membershipService.create({
			user: member,
			project: null,
			grant: {
				roleId: Number(viewerRole.id),
				permissionIds: [],
				languages: [],
			},
		});

		const response = await client
			.delete(`/admin/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken();

		response.assertStatus(302);

		const found = await Membership.findBy('id', membership.id);

		assert.isNull(found);
	});

	test('returns 404 when trying to manage a project membership through the admin routes', async ({ client }) => {
		const manager = await createManager();
		const viewerRole = await createRole('viewer', 'Viewer');
		const project = await ProjectFactory.create();
		const member = await UserFactory.create();
		const membership = await membershipService.create({
			user: member,
			project,
			grant: {
				roleId: Number(viewerRole.id),
				permissionIds: [],
				languages: [],
			},
		});

		const response = await client.delete(`/admin/memberships/${membership.id}`).loginAs(manager).withCsrfToken();

		response.assertStatus(404);
	});
});
