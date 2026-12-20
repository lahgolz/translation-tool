// oxlint-disable unbound-method

import app from '@adonisjs/core/services/app';
import drive from '@adonisjs/drive/services/main';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import Membership from '#memberships/models/membership';
import Project from '#projects/models/project';
import { SourceItemService } from '#source_items/services/source_item_service';
import { PNG_BUFFER } from '#test-helpers/files';
import { createUserWithGrants } from '#test-helpers/grants';

async function createProjectManager() {
	return createUserWithGrants(['project.view', 'project.manage']);
}

test.group('Projects (browser)', () => {
	test('distinguishes stored language codes on project cards, in the editor and export choices', async ({
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.merge({ name: 'Localized project', defaultLanguage: 'en' }).create();

		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'en-GB' }, { languageCode: 'es-419' }]);

		const user = await createUserWithGrants(['project.view', 'translation.export'], project);
		const sourceItems = await app.container.make(SourceItemService);

		await sourceItems.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor: user });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const list = await visit(route('projects.index'));

		await list.assertVisible(list.getByRole('link', { name: 'Localized project: English | English', exact: true }));
		await list.assertVisible(
			list.getByRole('link', {
				name: 'Localized project: English (United Kingdom) | English (United Kingdom)',
				exact: true,
			}),
		);
		await list.assertVisible(list.getByText('es-419', { exact: true }));

		const overview = await visit(route('projects.show', { projectId: project.id }));

		await overview.getByRole('link', { name: 'es-419', exact: true }).waitFor();
		await overview.getByRole('button', { name: 'Export', exact: true }).click();
		await overview.getByRole('combobox', { name: 'Languages', exact: true }).click();

		for (const name of [
			'English | English (en)',
			'English (United Kingdom) | English (United Kingdom) (en-GB)',
			'es-419',
		]) {
			await overview.getByRole('option', { name, exact: true }).waitFor();
		}

		const editor = await visit(route('projects.translations.index', { projectId: project.id }));

		for (const name of ['English (en)', 'English (en-GB)', 'es-419']) {
			await editor.getByRole('columnheader', { name, exact: true }).waitFor();
		}
	});

	test('opens each project language with the source first and shows missing translation status', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createUserWithGrants(['project.view', 'translation.update'], project);
		const sourceItems = await app.container.make(SourceItemService);
		await sourceItems.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor: user });
		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.show', { projectId: project.id }));
		await page.getByRole('link', { name: 'French | français (fr)' }).click();
		await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).waitFor();
		assert.equal(new URL(page.url()).searchParams.get('languages'), 'en,fr');
		assert.deepEqual(await page.getByRole('columnheader').allTextContents(), ['Key', 'English (en)', 'French (fr)']);
		const untranslated = page.getByRole('row').filter({ hasText: 'title' }).getByLabel('Untranslated');
		await untranslated.hover();
		await page.locator('[data-slot=tooltip-content]').filter({ hasText: 'Untranslated' }).waitFor();

		await page.goto(route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'fr,en' } }));
		await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).waitFor();
		assert.deepEqual(await page.getByRole('columnheader').allTextContents(), ['Key', 'English (en)', 'French (fr)']);

		await page.goto(route('projects.show', { projectId: project.id }));
		await page.getByRole('link', { name: 'English | English (en)' }).click();
		await page.getByRole('columnheader', { name: 'English (en)', exact: true }).waitFor();
		assert.equal(new URL(page.url()).searchParams.get('languages'), 'en');
		assert.equal(await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).count(), 0);
	});

	test('creates a project and switches to it from the list', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const user = await createProjectManager();

		await browserContext.loginAs(user);

		const page = await visit(route('projects.index'));

		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'New project' }).click();
		await page.getByLabel('Name').fill('Marketing site');
		await page.getByLabel('Languages').fill('English');
		await page.getByRole('option', { name: 'United States' }).click();
		await page.getByText('Set the project name and its languages.').click();
		await page.getByRole('button', { name: 'Create project' }).click();

		await page.waitForURL(/\/projects\/\d+$/);

		const project = await Project.findByOrFail('name', 'Marketing site');

		await page.assertPath(`/projects/${project.id}`);
		await page.assertTextContains('body', 'Marketing site');

		await page.goto(route('projects.index'));
		await page.getByRole('link', { name: 'Marketing site', exact: true }).click();

		await page.assertPath(`/projects/${project.id}`);
	});

	test('disables project creation until a language is added', async ({ visit, route, browserContext, assert }) => {
		await visit(route('home'));

		const user = await createProjectManager();

		await browserContext.loginAs(user);

		const page = await visit(route('projects.index'));

		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'New project' }).click();
		await page.getByLabel('Name').fill('Marketing site');

		assert.isTrue(await page.getByRole('button', { name: 'Create project' }).isDisabled());

		await page.getByLabel('Languages').fill('English');
		await page.getByRole('option', { name: 'United States' }).click();
		await page.getByText('Set the project name and its languages.').click();

		assert.isFalse(await page.getByRole('button', { name: 'Create project' }).isDisabled());
	});

	test('uploads and displays a project picture', async ({ visit, route, browserContext }) => {
		// oxlint-disable-next-line sonarjs/no-unused-vars -- Disposal restores the original disk.
		using _ = drive.fake('s3');

		await visit(route('home'));

		const user = await createProjectManager();

		await browserContext.loginAs(user);

		const page = await visit(route('projects.index'));

		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'New project' }).click();
		await page.getByLabel('Name').fill('Marketing site');
		await page.getByLabel('Languages').fill('English');
		await page.getByRole('option', { name: 'United States' }).click();
		await page.getByLabel('Picture').setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: PNG_BUFFER });
		await page.getByRole('button', { name: 'Create project' }).click();

		await page.waitForURL(/\/projects\/\d+$/);

		const project = await Project.findByOrFail('name', 'Marketing site');

		await page.assertPath(`/projects/${project.id}`);

		await page.locator('[data-slot="project-picture"]').waitFor({ state: 'attached' });
	});

	test('opens project settings from the list card dropdown', async ({ visit, route, browserContext }) => {
		await visit(route('home'));

		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await browserContext.loginAs(user);

		const page = await visit(route('projects.index'));

		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Project actions' }).click();
		await page.getByRole('menuitem', { name: 'Settings' }).click();

		await page.assertPath(`/projects/${project.id}/settings`);

		await page.getByLabel('Name').fill('Marketing Site Renamed');
		await page.getByRole('button', { name: 'Save changes' }).click();

		await page.assertPath(`/projects/${project.id}`);
		await page.assertTextContains('body', 'Marketing Site Renamed');
	});

	test('opens project settings from the show page', async ({ visit, route, browserContext }) => {
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.show', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('link', { name: 'Settings' }).click();

		await page.assertPath(`/projects/${project.id}/settings`);
	});

	test('opens Members settings from Projects for a membership-only manager', async ({
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();
		const unrelated = await ProjectFactory.create();
		const manager = await createUserWithGrants(['members.manage'], project);

		await visit(route('home'));
		await browserContext.loginAs(manager);

		const page = await visit(route('projects.index'));

		await page.assertNotExists(page.getByRole('button', { name: 'New project' }));
		await page.assertNotExists(page.getByRole('link', { name: unrelated.name }));

		await page.getByRole('link', { name: project.name, exact: true }).click();

		await page.assertPath(`/projects/${project.id}/settings`);

		await page.getByRole('tab', { name: 'Members', exact: true }).first().waitFor();

		await page.assertNotExists(page.getByRole('tab', { name: 'Languages', exact: true }));
		await page.assertNotExists(page.getByRole('tab', { name: 'General', exact: true }));
	});

	test('uploads a project picture through the picture dialog', async ({ visit, route, browserContext }) => {
		// oxlint-disable-next-line sonarjs/no-unused-vars -- Disposal restores the original disk.
		using _ = drive.fake('s3');
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Change project picture' }).click();
		await page
			.getByLabel('Picture', { exact: true })
			.setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: PNG_BUFFER });
		await page.getByRole('button', { name: 'Save' }).click();

		await page.assertPath(`/projects/${project.id}/settings`);

		await page.locator('[data-slot="project-picture"]').waitFor({ state: 'attached' });
	});

	test('adds a language to a project from the settings page', async ({ visit, route, browserContext }) => {
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('tab', { name: 'Languages' }).click();

		const language = page.getByRole('combobox', { name: 'Add a language' });

		await language.fill('Magyarország');
		await page.getByRole('option', { name: /Hungarian/ }).waitFor();
		await language.press('Enter');
		await page.getByRole('button', { name: 'Add language' }).click();

		await page.assertPath(`/projects/${project.id}/settings`);
		await page.assertTextContains('body', 'Magyar');
	});

	test('keeps the selected language after an assignment blocks adding it and lets the user retry', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		const assignment = await Membership.create({ userId: user.id, projectId: project.id });

		await assignment.related('languages').create({ languageCode: 'fr' });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');
		await page.getByRole('tab', { name: 'Languages' }).click();

		const language = page.getByRole('combobox', { name: 'Add a language' });

		await language.fill('French');
		await page.getByRole('option', { name: 'French | Français (fr)', exact: true }).click();

		const submit = page.getByRole('button', { name: 'Add language' });

		await submit.click();

		await page.getByText('Remove existing membership assignments for this language before adding it again').waitFor();

		assert.match(await language.inputValue(), /French/);

		await assignment.delete();
		await submit.click();
		await page.getByRole('button', { name: 'Remove French | Français (fr)' }).waitFor();

		assert.equal(await language.inputValue(), '');
	});

	test('removes a language from a project after confirming', async ({ visit, route, browserContext }) => {
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('tab', { name: 'Languages' }).click();
		await page.getByRole('button', { name: 'Remove French | Français (fr)' }).click();
		await page.getByRole('button', { name: 'Remove', exact: true }).click();

		await page.assertPath(`/projects/${project.id}/settings`);
		await page.assertNotExists(page.getByText('Français'));
	});

	test('sets a language as the default for a project', async ({ visit, route, browserContext }) => {
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('tab', { name: 'Languages' }).click();
		await page.getByRole('button', { name: 'Set French | Français (fr) as default' }).click();
		await page
			.getByRole('alertdialog')
			.getByText(/Keys with no text/)
			.waitFor();
		await page.getByRole('button', { name: 'Change default language' }).click();

		await page.assertPath(`/projects/${project.id}/settings`);

		await page.getByRole('button', { name: 'Remove English | English (en)' }).waitFor({ state: 'attached' });
	});

	test('cannot remove the default language', async ({ visit, route, browserContext }) => {
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
		}).create();

		await project.related('languages').create({ languageCode: 'en' });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('tab', { name: 'Languages' }).click();

		await page.assertTextContains('body', 'Default');
		await page.assertNotExists(page.getByRole('button', { name: /^Remove/ }));
	});

	test('deletes a project picture through the picture dialog', async ({ visit, route, browserContext }) => {
		// oxlint-disable-next-line sonarjs/no-unused-vars -- Disposal restores the original disk.
		using _ = drive.fake('s3');
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({
			name: 'Marketing site',
			defaultLanguage: 'en',
			picture: 'projects/existing.png',
		}).create();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.settings', { projectId: project.id }));

		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Change project picture' }).click();
		await page.getByRole('button', { name: 'Delete picture' }).click();

		await page.assertPath(`/projects/${project.id}/settings`);

		await page.locator('[data-slot="project-picture"]').waitFor({ state: 'detached' });
	});
});
