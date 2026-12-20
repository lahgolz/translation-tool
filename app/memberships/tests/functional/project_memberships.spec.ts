import app from '@adonisjs/core/services/app';
import mail from '@adonisjs/mail/services/main';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import DomainEvent from '#common/models/domain_event';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import type Project from '#projects/models/project';
import { createUserWithGrants, grantMembership, grantRole } from '#test-helpers/grants';
import { builtInRole, createRole } from '#test-helpers/roles';

import Invitation from '../../models/invitation.ts';
import Membership from '../../models/membership.ts';
import { InvitationService } from '../../services/invitation_service.ts';
import { MembershipService } from '../../services/membership_service.ts';

const invitationService = await app.container.make(InvitationService);
const membershipService = await app.container.make(MembershipService);

async function createProjectManager(project: Project) {
	return createUserWithGrants(['members.manage', 'project.view'], project);
}

test.group('Project memberships', () => {
	test('shows the members tab data on project settings for a project-scoped manager', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client.get(`/projects/${project.id}/settings`).loginAs(manager).withInertia();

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
		const settingsManager = await createUserWithGrants(['project.manage'], project);

		const viewerRole = await builtInRole('viewer');
		const projectMember = await UserFactory.create();

		await grantRole({ user: projectMember, role: viewerRole, project });

		const globalMember = await UserFactory.create();

		await grantRole({ user: globalMember, role: viewerRole });

		const invitation = await invitationService.create({
			email: 'private-invitee@example.com',
			project,
			grant: { roleId: Number(viewerRole.id), permissionIds: [], languages: [] },
			invitedBy: settingsManager,
		});

		const response = await client.get(`/projects/${project.id}/settings`).loginAs(settingsManager).withInertia();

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

		const response = await client.get(`/projects/${project.id}/settings`).loginAs(user).redirects(0);

		response.assertStatus(302);
		response.assertHeader('location', `/projects/${project.id}`);
	});

	test('lists project members and invitations, plus global members read-only', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await builtInRole('viewer');
		const globalMember = await createUserWithGrants(['project.view']);

		const projectMember = await UserFactory.create();
		const membership = await grantRole({ user: projectMember, role: viewerRole, project });

		const response = await client.get(`/projects/${project.id}/settings`).loginAs(manager).withInertia();

		const props = response.inertiaProps as {
			memberships: { id: number; isGlobal: boolean }[];
			globalMemberships: { user: { id: number }; isGlobal: boolean }[];
		};

		assert.isTrue(props.memberships.some((row) => row.id === membership.id && !row.isGlobal));
		assert.isTrue(props.globalMemberships.some((row) => row.user.id === globalMember.id && row.isGlobal));
	});

	test('invites a project translator with assigned languages', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await UserFactory.create();

		await grantRole({ user: manager, role: await builtInRole('manager') });

		const translatorRole = await builtInRole('translator');

		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);

		const invite = async (email: string, language: string) =>
			client
				.post(`/projects/${project.id}/invitations`)
				.loginAs(manager)
				.redirects(0)
				.withCsrfToken()
				.form({
					email,
					delivery: 'link',
					mode: 'role',
					roleId: String(translatorRole.id),
					'languages[]': [language],
				});

		const denied = await invite('blocked-translator@example.com', 'fr');

		denied.assertFlashMessage('error', 'You cannot grant permissions you do not have');
		assert.isNull(await Invitation.findBy('email', 'blocked-translator@example.com'));

		await grantRole({ user: manager, role: translatorRole, project, languages: ['fr'] });

		const outside = await invite('outside-assignment@example.com', 'de');

		outside.assertFlashMessage('error', 'You cannot grant access to languages outside your own assignments');

		const response = await invite('translator@example.com', 'fr');

		response.assertFlashMessage('success', 'Invitation created. Copy the link to share it.');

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
		const translatorRole = await builtInRole('translator');

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.id}/invitations`)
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
		const translatorRole = await builtInRole('translator');

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.id}/invitations`)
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
		const viewerRole = await builtInRole('viewer');

		const response = await client
			.post(`/projects/${project.id}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'project-viewer@example.com', delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertStatus(302);
	});

	test('rejects a global members.manage-less user from inviting into a project', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await UserFactory.create();
		const viewerRole = await builtInRole('viewer');

		const response = await client
			.post(`/projects/${project.id}/invitations`)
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
		const viewerRole = await builtInRole('viewer');

		await grantMembership(user, ['members.manage', 'project.view']);

		const response = await client
			.post(`/projects/${project.id}/invitations`)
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
		const viewerRole = await builtInRole('viewer');

		const response = await client
			.post(`/projects/${otherProject.id}/invitations`)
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
		const viewerRole = await builtInRole('viewer');
		const existingMember = await UserFactory.create();

		await grantRole({ user: existingMember, role: viewerRole, project });

		const response = await client
			.post(`/projects/${project.id}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: existingMember.email, delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertStatus(302);
		response.assertFlashMessage('error', 'This person is already a member of this project');
	});

	test('allows inviting a global member to an additional project membership', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await builtInRole('viewer');
		const globalMember = await createUserWithGrants(['project.view']);

		const response = await client
			.post(`/projects/${project.id}/invitations`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ email: globalMember.email, delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		response.assertStatus(302);
		response.assertFlashMessage('success', 'Invitation created. Copy the link to share it.');

		const invitation = await Invitation.findByOrFail('email', globalMember.email);

		assert.equal(invitation.projectId, project.id);
	});

	test('updates and removes a project membership', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await UserFactory.create();

		await grantRole({ user: manager, role: await builtInRole('manager'), project });

		const viewerRole = await builtInRole('viewer');
		const developerRole = await builtInRole('developer');
		const member = await UserFactory.create();
		const membership = await grantRole({ user: member, role: viewerRole, project });

		const updateResponse = await client
			.put(`/projects/${project.id}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'role', roleId: String(developerRole.id) });

		updateResponse.assertStatus(302);

		await membership.refresh();

		assert.equal(String(membership.roleId), String(developerRole.id));

		const retry = await client
			.put(`/projects/${project.id}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'role', roleId: String(developerRole.id) });

		retry.assertStatus(302);

		const destroyResponse = await client
			.delete(`/projects/${project.id}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken();

		destroyResponse.assertStatus(302);
		assert.isNull(await Membership.findBy('id', membership.id));

		const events = await DomainEvent.query()
			.where('entityType', 'membership')
			.where('entityId', membership.id)
			.orderBy('id');

		assert.deepEqual(
			events.map(({ eventType, projectId, actorId }) => ({ eventType, projectId, actorId })),
			[
				{ eventType: 'membership.changed', projectId: project.id, actorId: manager.id },
				{ eventType: 'membership.removed', projectId: project.id, actorId: manager.id },
			],
		);

		const previousGrant = { roleId: Number(viewerRole.id), permissionIds: [], languages: [] };
		const grant = { roleId: Number(developerRole.id), permissionIds: [], languages: [] };

		assert.deepEqual(events[0].metadata, { userId: member.id, email: member.email, previousGrant, grant });
		assert.deepEqual(events[1].metadata, { userId: member.id, email: member.email, grant });
	});

	test('supersedes a pending sibling invitation for the same recipient and scope', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await UserFactory.create();

		await grantRole({ user: manager, role: await builtInRole('manager'), project });

		const viewerRole = await builtInRole('viewer');
		const developerRole = await builtInRole('developer');

		await client
			.post(`/projects/${project.id}/invitations`)
			.loginAs(manager)
			.withCsrfToken()
			.form({ email: 'sibling@example.com', delivery: 'link', mode: 'role', roleId: String(developerRole.id) });

		const firstInvitation = await Invitation.findByOrFail('email', 'sibling@example.com');

		await client
			.post(`/projects/${project.id}/invitations`)
			.loginAs(manager)
			.withCsrfToken()
			.form({ email: 'sibling@example.com', delivery: 'link', mode: 'role', roleId: String(viewerRole.id) });

		assert.isNull(await Invitation.findBy('id', firstInvitation.id));

		const pending = await Invitation.query().where('email', 'sibling@example.com').whereNull('acceptedAt');

		assert.lengthOf(pending, 1);
		assert.equal(String(pending[0].roleId), String(viewerRole.id));
	});

	test('rejects an invitation carrying authority above the inviter ceiling', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);

		await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const response = await client
			.post(`/projects/${project.id}/invitations`)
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
		const manager = await createUserWithGrants(['members.manage'], project);
		const membership = await Membership.query()
			.where('userId', manager.id)
			.where('projectId', project.id)
			.firstOrFail();

		await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const response = await client
			.put(`/projects/${project.id}/memberships/${membership.id}`)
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
		const role = await builtInRole('viewer');
		const membership = await grantRole({ user: member, role, project });

		const response = await client
			.put(`/projects/${project.id}/memberships/${membership.id}`)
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

	test('offers and delegates only languages covered by the actor’s effective permissions', async ({
		client,
		assert,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'fr' }, { languageCode: 'de' }]);

		const manager = await createUserWithGrants(['members.manage']);
		const translator = await builtInRole('translator');
		const unrestricted = await createRole('unrestricted-editor', 'Unrestricted editor');
		const canTranslate = await Acl.permission().create({ slug: 'translation.update', title: 'Edit translations' });

		await Acl.role(unrestricted).sync([canTranslate.slug]);
		await grantRole({ user: manager, role: translator, project, languages: ['fr'] });

		const settings = await client.get(`/projects/${project.id}/settings`).loginAs(manager).withInertia();

		settings.assertInertiaPropsContains({
			roleOptions: [{ id: translator.id, allowedLanguages: ['fr'] }],
			permissionOptions: [{ slug: 'project.view' }, { slug: 'members.manage' }],
		});

		const invite = async (email: string, assignment: Record<string, string | string[]>) =>
			client
				.post(`/projects/${project.id}/invitations`)
				.loginAs(manager)
				.redirects(0)
				.withCsrfToken()
				.form({ email, delivery: 'link', ...assignment });
		const french = await invite('french@example.com', {
			mode: 'role',
			roleId: String(translator.id),
			'languages[]': ['fr'],
		});

		french.assertFlashMessage('success', 'Invitation created. Copy the link to share it.');

		const german = await invite('german@example.com', {
			mode: 'role',
			roleId: String(translator.id),
			'languages[]': ['de'],
		});

		german.assertFlashMessage('error', 'You cannot grant access to languages outside your own assignments');

		const custom = await invite('custom@example.com', { mode: 'permissions', 'permissions[]': [canTranslate.slug] });

		custom.assertFlashMessage('error', 'You cannot grant permissions you do not have');

		const broadRole = await invite('role@example.com', { mode: 'role', roleId: String(unrestricted.id) });

		broadRole.assertFlashMessage('error', 'You cannot grant permissions you do not have');

		const member = await UserFactory.create();
		const membership = await grantRole({ user: member, role: translator, project, languages: ['fr'] });

		const edit = await client
			.put(`/projects/${project.id}/memberships/${membership.id}`)
			.loginAs(manager)
			.redirects(0)
			.withCsrfToken()
			.form({ mode: 'role', roleId: String(translator.id), 'languages[]': ['de'] });

		edit.assertFlashMessage('error', 'You cannot grant access to languages outside your own assignments');

		await membership.load('languages');

		assert.deepEqual(
			membership.languages.map(({ languageCode }) => languageCode),
			['fr'],
		);

		const global = await membershipService.findFor(manager, null);
		const manage = await Acl.permission().create({ slug: 'members.manage', title: 'Manage members' });

		if (!global) {
			throw new Error('Missing global membership fixture');
		}

		await global.related('permissions').sync([Number(manage.id), Number(canTranslate.id)]);

		const widened = await invite('global-rights@example.com', {
			mode: 'permissions',
			'permissions[]': [canTranslate.slug],
		});

		widened.assertFlashMessage('success', 'Invitation created. Copy the link to share it.');
		assert.lengthOf(await invitationService.listFor(project), 2);
	});

	test('returns 404 when trying to manage a global membership through a project route', async ({ client }) => {
		const project = await ProjectFactory.create();
		const manager = await createProjectManager(project);
		const viewerRole = await builtInRole('viewer');
		const globalMember = await UserFactory.create();
		const membership = await grantRole({ user: globalMember, role: viewerRole });

		const response = await client
			.delete(`/projects/${project.id}/memberships/${membership.id}`)
			.loginAs(manager)
			.withCsrfToken();

		response.assertStatus(404);
	});
	test('rejects invitation actions through routes belonging to another scope', async ({ client, assert }) => {
		using fake = mail.fake();
		const project = await ProjectFactory.create();
		const other = await ProjectFactory.create();
		const manager = await createUserWithGrants(['members.manage']);
		const role = await builtInRole('viewer');
		const invitation = await invitationService.create({
			email: 'project-invitee@example.test',
			project,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});

		const copied = await client.get(`/projects/${project.id}/invitations/${invitation.id}/link`).loginAs(manager);

		copied.assertStatus(200);
		copied.assertHeader('cache-control', 'no-store');
		copied.assertBody({ url: invitationService.linkFor(invitation) });

		for (const base of ['/admin', `/projects/${other.id}`]) {
			const copy = await client.get(`${base}/invitations/${invitation.id}/link`).loginAs(manager);
			const resend = await client.post(`${base}/invitations/${invitation.id}/resend`).loginAs(manager).withCsrfToken();
			const remove = await client.delete(`${base}/invitations/${invitation.id}`).loginAs(manager).withCsrfToken();

			copy.assertStatus(404);
			resend.assertStatus(404);
			remove.assertStatus(404);
		}

		fake.mails.assertNoneQueued();
		assert.isNotNull(await Invitation.findBy('id', invitation.id));
	});
});
