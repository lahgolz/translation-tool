// oxlint-disable unbound-method

import app from '@adonisjs/core/services/app';
import mail from '@adonisjs/mail/services/main';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Invitation from '#memberships/models/invitation';
import Membership from '#memberships/models/membership';
import { createUserWithGrants, grantMembership, grantRole } from '#test-helpers/grants';
import { createRole, createViewerRole } from '#test-helpers/roles';

import InvitationNotification from '../../mails/invitation_notification.ts';
import { InvitationService } from '../../services/invitation_service.ts';

const invitationService = await app.container.make(InvitationService);

async function createManager() {
	return createUserWithGrants(['members.manage', 'project.manage', 'project.view']);
}

test.group('Memberships (browser)', () => {
	test('moves between the members and roles tabs', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const manager = await createManager();

		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));

		await page.waitForLoadState('networkidle');

		await page.assertTextContains('body', 'Invite user');

		const adminTabs = page.getByRole('tablist').filter({ has: page.getByRole('tab', { name: 'Roles' }) });

		await adminTabs.getByRole('tab', { name: 'Roles' }).click();

		await page.assertVisible(page.getByRole('button', { name: 'New role' }));

		await adminTabs.getByRole('tab', { name: 'Members' }).click();

		await page.assertVisible(page.getByRole('button', { name: 'Invite user' }));
	});

	test('keeps the role deletion confirmation open on failure and permits a single retry', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const manager = await createManager();
		const role = await createRole('custom-reviewer', 'Custom reviewer');
		const member = await UserFactory.create();
		const membership = await grantRole({ user: member, role });

		for (let index = 0; index < 5; index += 1) {
			await createRole(`before-${index}`, `Before ${index}`);
			await createRole(`following-${index}`, `Following ${index}`);
		}

		await visit(route('home'));
		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));

		await page.waitForLoadState('networkidle');
		await page.getByRole('tab', { name: 'Roles' }).click();

		const trigger = page
			.locator('[data-slot="card"]')
			.filter({ hasText: 'Custom reviewer' })
			.getByRole('button', { name: 'Delete role' });

		await trigger.scrollIntoViewIfNeeded();

		const scroll = await page.evaluate<number>('window.scrollY');

		assert.isAbove(scroll, 0);

		await trigger.click();

		const confirmation = page.getByRole('alertdialog');
		const remove = confirmation.getByRole('button', { name: 'Delete role' });
		let requests = 0;

		page.on('request', (request) => {
			if (request.method() === 'DELETE') {
				requests += 1;
			}
		});

		await page.evaluate(
			"document.addEventListener('inertia:before', (event) => event.preventDefault(), { once: true })",
		);
		await remove.click();

		await page.assertVisible(confirmation);
		assert.equal(requests, 0);

		await page.route(
			'**/admin/roles/custom-reviewer',
			async (request) => {
				await request.abort('failed');
			},
			{ times: 1 },
		);
		await remove.click();
		await page.getByText('Could not complete the request. Please try again.').waitFor();

		await page.assertVisible(confirmation);

		await remove.click();
		await page.getByText('Reassign or remove members using this role before deleting it.').waitFor();

		await page.assertVisible(confirmation);
		assert.equal(await page.evaluate<number>('window.scrollY'), scroll);

		await membership.delete();
		await remove.and(page.locator(':enabled')).waitFor();
		await page.evaluate(
			"(() => { const button = document.querySelector('[data-slot=alert-dialog-action]'); button.click(); button.click(); })()",
		);
		await confirmation.waitFor({ state: 'hidden' });
		await page.getByText('Role deleted', { exact: true }).waitFor();

		await page.assertNotExists(page.getByText('Custom reviewer', { exact: true }));
		assert.equal(requests, 3);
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

	test('keeps a rejected invitation form open and shows the exact new link after retry', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const manager = await createManager();
		const role = await createViewerRole();
		const invitee = await UserFactory.merge({ email: 'copy-invitee@example.com' }).create();
		const original = await invitationService.create({
			email: invitee.email,
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});
		const membership = await Membership.create({ userId: invitee.id, projectId: null, roleId: Number(role.id) });

		await visit(route('home'));
		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));

		await page.waitForLoadState('networkidle');
		await page.getByRole('button', { name: 'Invite user' }).click();

		const dialog = page.getByRole('dialog');
		const email = dialog.getByLabel('Email');
		const submit = dialog.getByRole('button', { name: 'Send invitation' });

		await email.fill(invitee.email);
		await dialog.getByLabel('Role').click();
		await page.getByRole('option', { name: 'Viewer' }).click();
		await dialog.getByLabel('Delivery').click();
		await page.getByRole('option', { name: 'Copy link' }).click();
		await submit.click();

		await page.getByText('This person is already a member of all projects').waitFor();
		await email.waitFor();

		assert.equal(await email.inputValue(), invitee.email);

		await membership.delete();
		await email.fill('Copy-Invitee@EXAMPLE.com');
		await submit.click();

		const link = dialog.getByRole('textbox', { name: 'Link' });

		await link.waitFor();

		const saved = await Invitation.findByOrFail('email', invitee.email);

		assert.notEqual(saved.token, original.token);
		assert.equal(await link.inputValue(), invitationService.linkFor(saved));
	});

	test('lists global members as read-only on the project members tab', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const manager = await createManager();
		const globalMember = await createUserWithGrants(['project.view']);
		const project = await ProjectFactory.create();

		await browserContext.loginAs(manager);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('tab', { name: 'Members' }).click();

		await page.assertTextContains('body', globalMember.email);
		await page.assertTextContains('body', 'Managed globally');
	});

	test('keeps existing permissions the manager cannot grant when editing access', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });

		const manager = await createManager();
		const translator = await createRole('translator', 'Translator');

		await Acl.role(translator).sync(['project.view', 'translation.update']);
		await grantRole({ user: manager, role: translator, project, languages: ['fr'] });

		const member = await UserFactory.create();
		const membership = await grantMembership(member, ['project.view', 'translation.update'], project);

		await visit(route('home'));
		await browserContext.loginAs(manager);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.getByRole('tab', { name: 'Members', exact: true }).click();

		const row = page.getByRole('row').filter({ hasText: member.email });
		const edit = row.getByRole('button', { name: 'Edit access' });
		const dialog = page.getByRole('dialog');

		await edit.click();

		await page.assertTextContains(dialog, 'These existing permissions are kept when you save.');

		await dialog.getByRole('button', { name: 'Save changes' }).click();
		await dialog.waitFor({ state: 'hidden' });

		await page.assertTextContains(row, '2 permissions');

		await edit.click();
		await dialog.getByRole('checkbox', { name: 'project.view', exact: true }).click();
		await dialog.getByRole('button', { name: 'Save changes' }).click();
		await dialog.waitFor({ state: 'hidden' });
		await membership.load('permissions');

		assert.deepEqual(
			membership.permissions.map(({ slug }) => slug),
			['translation.update'],
		);
	});

	test('finds delegable languages by native country and stored code', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.create();

		await project
			.related('languages')
			.createMany([{ languageCode: 'de-DE' }, { languageCode: 'es-419' }, { languageCode: 'fr' }]);

		const manager = await createManager();
		const role = await createRole('translator', 'Translator');

		await Acl.role(role).sync(['project.view', 'translation.update']);
		await grantRole({ user: manager, role, project, languages: ['de-DE', 'es-419'] });

		await visit(route('home'));
		await browserContext.loginAs(manager);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');
		await page.getByRole('tab', { name: 'Members', exact: true }).click();
		await page.getByRole('button', { name: 'Invite user' }).click();

		const dialog = page.getByRole('dialog');

		await dialog.getByLabel('Email').fill('locale-invitee@example.com');
		await dialog.getByLabel('Role').click();
		await page.getByRole('option', { name: 'Translator' }).click();

		const languages = dialog.getByRole('combobox', { name: 'Languages' });

		await languages.fill('French');
		await page.getByText('No languages found.', { exact: true }).waitFor();
		await languages.fill('Deutschland');
		await page.getByRole('option', { name: /German/ }).waitFor();
		await languages.press('Enter');
		await languages.fill('es-419');
		await page.getByRole('option', { name: 'es-419', exact: true }).waitFor();
		await languages.press('Enter');
		await dialog.getByRole('button', { name: 'Send invitation' }).click();
		await dialog.waitFor({ state: 'hidden' });

		const invitations = await invitationService.listFor(project);

		assert.lengthOf(invitations, 1);
		assert.sameMembers(
			invitations[0].languages.map(({ languageCode }) => languageCode),
			['de-DE', 'es-419'],
		);
	});

	for (const scope of ['global', 'project'] as const) {
		test(`routes every membership panel action to its ${scope} scope`, async ({
			visit,
			route,
			browserContext,
			assert,
		}) => {
			using fake = mail.fake();
			const project = scope === 'project' ? await ProjectFactory.create() : null;
			const manager = await createUserWithGrants(['members.manage', 'project.view'], project);
			const viewer = await createViewerRole();
			const developer = await createRole('developer', 'Developer');
			const member = await UserFactory.create();
			const membership = await grantRole({ user: member, role: viewer, project });
			const email = `${scope}-invitee@example.test`;

			await visit(route('home'));
			await browserContext.loginAs(manager);

			const page = await visit(project ? route('projects.settings', { projectId: project.id }) : route('admin.index'));

			await page.waitForLoadState('networkidle');

			const memberRow = page.getByRole('row').filter({ hasText: member.email });
			const dialog = page.getByRole('dialog');
			const confirmation = page.getByRole('alertdialog');

			await memberRow.getByRole('button', { name: 'Edit access' }).click();
			await dialog.getByLabel('Role').click();
			await page.getByRole('option', { name: 'Developer' }).click();
			await dialog.getByRole('button', { name: 'Save changes' }).click();
			await dialog.waitFor({ state: 'hidden' });

			await membership.refresh();

			assert.equal(membership.roleId, Number(developer.id));

			await memberRow.getByRole('button', { name: 'Remove membership' }).click();
			await confirmation.getByRole('button', { name: 'Remove', exact: true }).click();
			await memberRow.waitFor({ state: 'hidden' });

			assert.isNull(await Membership.findBy('id', membership.id));

			await page.getByRole('button', { name: 'Invite user' }).click();
			await dialog.getByLabel('Email').fill(email);
			await dialog.getByLabel('Role').click();
			await page.getByRole('option', { name: 'Viewer' }).click();
			await dialog.getByLabel('Delivery').click();
			await page.getByRole('option', { name: 'Copy link' }).click();
			await dialog.getByRole('button', { name: 'Send invitation' }).click();
			await dialog.getByRole('textbox', { name: 'Link' }).waitFor();
			await dialog.getByRole('button', { name: 'Done' }).click();

			const invitation = await Invitation.findByOrFail('email', email);

			assert.equal(invitation.projectId, project?.id ?? null);

			await page.getByRole('tab', { name: /Invitations/ }).click();

			const invitationRow = page.getByRole('row').filter({ hasText: email });

			await page.evaluate(`Object.defineProperty(navigator, 'clipboard', {
				configurable: true,
				value: { writeText: async (value) => { window.copiedInvitationLink = value; } },
			})`);
			await invitationRow.getByRole('button', { name: 'Copy invitation link' }).click();
			await page.getByText('Invitation link copied', { exact: true }).waitFor();

			const clipboard = await page.evaluate('window.copiedInvitationLink');

			assert.equal(clipboard, invitationService.linkFor(invitation));

			await invitationRow.getByRole('button', { name: 'Resend email' }).click();
			await page.getByText('Invitation email queued', { exact: true }).waitFor();

			fake.mails.assertQueued(InvitationNotification, ({ message }) => message.hasTo(email));

			await page.getByRole('tab', { name: /Invitations/ }).click();
			await invitationRow.getByRole('button', { name: 'Remove invitation' }).click();
			await confirmation.getByRole('button', { name: 'Remove', exact: true }).click();
			await invitationRow.waitFor({ state: 'hidden' });

			assert.isNull(await Invitation.findBy('id', invitation.id));
		});
	}

	test('does not copy an invitation revoked after the membership panel opened', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const manager = await createManager();
		const role = await createViewerRole();
		const invitation = await invitationService.create({
			email: 'stale-link@example.test',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: manager,
		});

		await visit(route('home'));
		await browserContext.loginAs(manager);

		const page = await visit(route('admin.index'));

		await page.waitForLoadState('networkidle');
		await page.getByRole('tab', { name: /Invitations/ }).click();
		await page.getByText(invitation.email, { exact: true }).waitFor();
		await page.evaluate(`Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText: async (value) => { window.copiedInvitationLink = value; } },
		})`);

		await invitationService.remove(invitation, manager);
		await page
			.getByRole('row')
			.filter({ hasText: invitation.email })
			.getByRole('button', { name: 'Copy invitation link' })
			.click();
		await page.getByText('This invitation link is no longer active.', { exact: true }).waitFor();

		assert.isUndefined(await page.evaluate('window.copiedInvitationLink'));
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

		await page.assertNotVisible(page.getByText(invitation.email));
		await page.assertNotVisible(page.getByText(invitation.token));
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
