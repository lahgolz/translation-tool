// oxlint-disable unbound-method

import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import InvitationService from '#memberships/services/invitation_service';
import { grantMembership } from '#test-helpers/grants';

const invitationService = await app.container.make(InvitationService);

async function createManager() {
	const user = await UserFactory.create();

	await grantMembership(user, ['members.manage', 'project.manage', 'project.view']);

	return user;
}

async function createViewerRole() {
	const permission = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
	const role = await Acl.role().create({ slug: 'viewer', title: 'Viewer' });

	await Acl.role(role).sync([permission.slug]);

	return role;
}

test.group('Memberships (browser)', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('moves between the members and roles tabs', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const manager = await createManager();
		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));
		await page.waitForLoadState('networkidle');

		await page.assertTextContains('body', 'Invite user');

		await page.getByRole('tab', { name: 'Roles' }).click();
		await page.getByRole('button', { name: 'New role' }).waitFor({ state: 'attached' });

		await page.getByRole('tab', { name: 'Members' }).click();
		await page.getByRole('button', { name: 'Invite user' }).waitFor({ state: 'attached' });
	});

	test('invites a global member with a role from the admin panel', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const manager = await createManager();
		const role = await createViewerRole();

		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Invite user' }).click();
		await page.getByLabel('Email').fill('invitee@example.com');
		await page.getByLabel('Role').click();
		await page.getByRole('option', { name: role.title ?? 'Viewer' }).click();
		await page.getByRole('button', { name: 'Send invitation' }).click();

		await page.getByRole('tab', { name: /Invitations/ }).click();
		await page.assertTextContains('body', 'invitee@example.com');
	});

	test('lists global members as read-only on the project members tab', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const manager = await createManager();
		const globalMember = await UserFactory.create();
		await grantMembership(globalMember, ['project.view']);
		const project = await ProjectFactory.create();

		await browserContext.loginAs(manager);

		const page = await visit(route('projects.settings', { slug: project.slug }));
		await page.waitForLoadState('networkidle');

		await page.getByRole('tab', { name: 'Members' }).click();

		await page.assertTextContains('body', globalMember.email);
		await page.assertTextContains('body', 'Managed globally');
	});

	test('never exposes invitation data in plaintext browser history', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		await visit(route('home'));

		const manager = await createManager();
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'sensitive-invitee@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});

		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));
		await page.waitForLoadState('networkidle');
		await page.getByRole('tab', { name: /Invitations/ }).click();
		await page.assertTextContains('body', invitation.email);

		const historyState = await page.evaluate('JSON.stringify(window.history.state)');
		assert.notInclude(historyState, invitation.email);
		assert.notInclude(historyState, invitation.token);

		await page.getByRole('button', { name: 'Open user menu' }).click();
		await page.getByRole('menuitem', { name: 'Log out' }).click();
		await page.assertPath('/login');

		await page.goBack();
		await page.waitForLoadState('networkidle');

		await page.assertTextContains('body', 'Login');

		const bodyText = await page.locator('body').innerText();
		assert.notInclude(bodyText, invitation.email);
		assert.notInclude(bodyText, invitation.token);
	});

	test('accepts an invitation by registering a new account', async ({ visit, route }) => {
		const role = await createViewerRole();
		const inviter = await createManager();
		const invitation = await invitationService.create({
			email: 'new-teammate@example.com',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: inviter,
		});

		const page = await visit(route('invitations.show', { token: invitation.token }));
		await page.waitForLoadState('networkidle');

		await page.assertTextContains('body', 'new-teammate@example.com');

		await page.getByLabel('Name').fill('New Teammate');
		await page.getByLabel('Password', { exact: true }).fill('secret123');
		await page.getByLabel('Confirm password').fill('secret123');
		await page.getByRole('button', { name: 'Create account and accept' }).click();

		await page.assertPath('/projects');
	});
});
