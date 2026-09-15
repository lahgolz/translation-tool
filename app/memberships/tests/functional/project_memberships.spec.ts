import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Invitation from '#memberships/models/invitation';
import Membership from '#memberships/models/membership';
import InvitationService from '#memberships/services/invitation_service';
import MembershipService from '#memberships/services/membership_service';
import { grantMembership } from '#test-helpers/grants';

const invitationService = await app.container.make(InvitationService);
const membershipService = await app.container.make(MembershipService);

async function createProjectManager(project: Awaited<ReturnType<typeof ProjectFactory.create>>) {
	const user = await UserFactory.create();

	await grantMembership(user, ['members.manage'], project);

	return user;
}

async function createRole(slug: string, title: string) {
	return Acl.role().create({ slug, title });
}

test.group('Project memberships', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('shows the members tab data on project settings for a project-scoped manager', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client.get(`/projects/${project.slug}/settings`).loginAs(manager).withInertia();

		response.assertStatus(200);
		response.assertInertiaPropsContains({
			canManageProject: false,
			canManageMembers: true,
		});
	});

	test('does not expose membership data or invitation links to a project settings manager', async ({
		client,
		assert,
	}) => {
		const project = await ProjectFactory.create();
		const settingsManager = await UserFactory.create();

		await grantMembership(settingsManager, ['project.manage'], project);

		const viewerRole = await createRole('viewer', 'Viewer');
		const projectMember = await UserFactory.create();

		await membershipService.create(projectMember, project, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});

		const globalMember = await UserFactory.create();

		await membershipService.create(globalMember, null, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});

		const invitation = await invitationService.create({
			email: 'private-invitee@example.com',
			project,
			grant: { roleId: Number(viewerRole.id), permissionIds: [], languages: [] },
			invitedBy: settingsManager,
		});

		const response = await client.get(`/projects/${project.slug}/settings`).loginAs(settingsManager).withInertia();
		const props = response.inertiaProps as {
			memberships: unknown[];
			globalMemberships: unknown[];
			invitations: unknown[];
			roleOptions: unknown[];
			permissionOptions: unknown[];
		};

		response.assertStatus(200);
		response.assertInertiaPropsContains({ canManageProject: true, canManageMembers: false });
		assert.deepEqual(props.memberships, []);
		assert.deepEqual(props.globalMemberships, []);
		assert.deepEqual(props.invitations, []);
		assert.deepEqual(props.roleOptions, []);
		assert.deepEqual(props.permissionOptions, []);

		const serializedProps = JSON.stringify(props);
		assert.notInclude(serializedProps, invitation.token);
		assert.notInclude(serializedProps, invitation.email);
		assert.notInclude(serializedProps, projectMember.email);
		assert.notInclude(serializedProps, globalMember.email);
	});

	test('rejects the settings page for a user with neither project.manage nor members.manage', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await UserFactory.create();

		const response = await client.get(`/projects/${project.slug}/settings`).loginAs(user);

		response.assertStatus(403);
	});

	test('lists project members and invitations, plus global members read-only', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');
		const globalMember = await UserFactory.create();

		await grantMembership(globalMember, ['project.view']);

		const projectMember = await UserFactory.create();
		const membership = await membershipService.create(projectMember, project, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});

		const response = await client.get(`/projects/${project.slug}/settings`).loginAs(manager).withInertia();

		const props = response.inertiaProps as {
			memberships: { id: number; isGlobal: boolean }[];
			globalMemberships: { user: { id: number }; isGlobal: boolean }[];
		};

		assert.isTrue(props.memberships.some((row) => row.id === membership.id && !row.isGlobal));
		assert.isTrue(props.globalMemberships.some((row) => row.user.id === globalMember.id && row.isGlobal));
	});

	test('invites a project translator with assigned languages', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const translatorRole = await createRole('translator', 'Translator');

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({
				email: 'translator@example.com',
				delivery: 'link',
				mode: 'role',
				roleId: String(translatorRole.id),
				'languages[]': ['fr'],
			});

		response.assertStatus(302);

		const invitation = await Invitation.query()
			.where('email', 'translator@example.com')
			.preload('languages')
			.firstOrFail();

		assert.equal(invitation.projectId, project.id);
		assert.sameMembers(
			invitation.languages.map((language) => language.languageCode),
			['fr'],
		);
	});

	test('rejects a project translator invite without any language', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const translatorRole = await createRole('translator', 'Translator');

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'no-language@example.com', delivery: 'link', mode: 'role', roleId: String(translatorRole.id) });

		response.assertStatus(302);
		response.assertFlashMessage('error', `Select at least one language for the ${translatorRole.title} role`);
	});

	test('rejects languages outside the project active languages', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const translatorRole = await createRole('translator', 'Translator');

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({
				email: 'bad-language@example.com',
				delivery: 'link',
				mode: 'role',
				roleId: String(translatorRole.id),
				'languages[]': ['de'],
			});

		response.assertStatus(302);
		response.assertFlashMessage('error', 'Languages must be active languages of this project');
	});

	test('invites a project viewer without languages', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'project-viewer@example.com', delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertStatus(302);
	});

	test('rejects a global members.manage-less user from inviting into a project', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await UserFactory.create();
		const viewerRole = await createRole('viewer', 'Viewer');

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'blocked@example.com', delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertHeader('location', '/projects');
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('allows a global members.manage user to invite into any project', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await UserFactory.create();
		const viewerRole = await createRole('viewer', 'Viewer');

		await grantMembership(user, ['members.manage']);

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({
				email: 'global-manager-invite@example.com',
				delivery: 'link',
				mode: 'role',
				roleId: String(viewerRole.id),
			});

		response.assertStatus(302);
	});

	test('does not let a project-scoped manager invite into a different project', async ({ client }) => {
		const project = await ProjectFactory.create();
		const otherProject = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');

		const response = await client
			.post(`/projects/${otherProject.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'cross-project@example.com', delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertHeader('location', '/projects');
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('rejects inviting a user who is already a member of the project', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');
		const existingMember = await UserFactory.create();

		await membershipService.create(existingMember, project, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: existingMember.email, delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertStatus(302);
		response.assertFlashMessage('error', 'This person is already a member of this project');
	});

	test('rejects inviting a user who is already a member of all projects', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');
		const globalMember = await UserFactory.create();

		await grantMembership(globalMember, ['project.view']);

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: globalMember.email, delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertStatus(302);
		response.assertFlashMessage('error', 'This person is already a member of this project');
	});

	test('updates and removes a project membership', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');
		const developerRole = await createRole('developer', 'Developer');
		const member = await UserFactory.create();
		const membership = await membershipService.create(member, project, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});

		const updateResponse = await client
			.put(`/projects/${project.slug}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'role', roleId: String(developerRole.id) });

		updateResponse.assertStatus(302);
		await membership.refresh();
		assert.equal(String(membership.roleId), String(developerRole.id));

		const destroyResponse = await client
			.delete(`/projects/${project.slug}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken();

		destroyResponse.assertStatus(302);
		assert.isNull(await Membership.find(membership.id));
	});

	test('supersedes a pending sibling invitation for the same recipient and scope', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');
		const developerRole = await createRole('developer', 'Developer');

		await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.withCsrfToken()
			.form({ email: 'sibling@example.com', delivery: 'link', mode: 'role', roleId: String(developerRole.id) });

		const firstInvitation = await Invitation.findByOrFail('email', 'sibling@example.com');

		await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.withCsrfToken()
			.form({ email: 'sibling@example.com', delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		assert.isNull(await Invitation.find(firstInvitation.id));

		const pending = await Invitation.query().where('email', 'sibling@example.com').whereNull('acceptedAt');
		assert.lengthOf(pending, 1);
		assert.equal(String(pending[0].roleId), String(viewerRole.id));
	});

	test('rejects an invitation carrying authority above the inviter ceiling', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);

		await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const response = await client
			.post(`/projects/${project.slug}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({
				email: 'accomplice@example.com',
				delivery: 'link',
				mode: 'permissions',
				'permissions[]': ['project.manage'],
			});

		response.assertStatus(302);
		response.assertFlashMessage('error', 'You cannot grant permissions you do not have');

		const invitation = await Invitation.findBy('email', 'accomplice@example.com');
		assert.isNull(invitation);
	});

	test('rejects a project manager escalating their own membership above their ceiling', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const membership = await Membership.query()
			.where('userId', manager.id)
			.where('projectId', project.id)
			.firstOrFail();

		await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const response = await client
			.put(`/projects/${project.slug}/memberships/${membership.id}`)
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

	test('allows a project manager to grant a permission within their own ceiling', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const member = await UserFactory.create();
		const membership = await membershipService.create(member, project, {
			roleId: null,
			permissionIds: [],
			languages: [],
		});

		const response = await client
			.put(`/projects/${project.slug}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'permissions', 'permissions[]': ['members.manage'] });

		response.assertStatus(302);

		await membership.refresh();
		await membership.load('permissions');

		assert.sameMembers(
			membership.permissions.map((permission) => permission.slug),
			['members.manage'],
		);
	});

	test('returns 404 when trying to manage a global membership through a project route', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await createRole('viewer', 'Viewer');
		const globalMember = await UserFactory.create();
		const membership = await membershipService.create(globalMember, null, {
			roleId: Number(viewerRole.id),
			permissionIds: [],
			languages: [],
		});

		const response = await client
			.delete(`/projects/${project.slug}/memberships/${membership.id}`)
			.loginAs(manager)
			.withCsrfToken();

		response.assertStatus(404);
	});
});
