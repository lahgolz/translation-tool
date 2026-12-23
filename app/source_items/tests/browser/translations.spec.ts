import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Project from '#projects/models/project';
import { ProjectService } from '#projects/services/project_service';
import { createUserWithGrants } from '#test-helpers/grants';
import { createFRTranslation } from '#test-helpers/translations';

import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const sourceItemService = await app.container.make(SourceItemService);

async function createEditor(project: Project) {
	return createUserWithGrants(
		[
			'project.view',
			'key.create',
			'key.rename',
			'source_item.update',
			'source_item.archive',
			'source_item.delete',
			'translation.update',
		],
		project,
	);
}

test.group('Translations (browser)', () => {
	test('applies editor filters and refreshes the matching work queue after saving', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'es' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update', 'translation.review'], project);

		await sourceItemService.createKeys({
			project,
			actor: user,
			inputs: [
				{ keyName: 'sign-in', namespace: 'auth', tags: 'mobile', sourceText: 'Sign in' },
				{ keyName: 'sign-out', namespace: 'auth', tags: 'web', sourceText: 'Sign out' },
				{ keyName: 'checkout', namespace: 'billing', tags: 'mobile', sourceText: 'Sign in to checkout' },
				{ keyName: 'root-key', sourceText: 'Root text' },
			],
		});

		await visit(route('home'));
		await browserContext.loginAs(user);

		const index = route('projects.translations.index', { projectId: project.id });
		const page = await visit(index);

		const selectedCodes =
			(await page
				.getByRole('combobox', { name: 'Languages', exact: true })
				.locator('[data-slot=select-value]')
				.textContent()) ?? '';
		assert.sameMembers(selectedCodes.split(', '), ['en', 'fr', 'es']);
		await page.getByLabel('Search').fill('sign');
		await page.getByRole('combobox', { name: 'Languages', exact: true }).click();
		await page.getByRole('option', { name: 'English (en) (source)', exact: true }).click();
		await page.getByRole('option', { name: 'Spanish (es)', exact: true }).click();
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Translation state' }).click();
		await page.getByRole('option', { name: 'Untranslated', exact: true }).click();
		await page.getByRole('combobox', { name: 'Namespace', exact: true }).click();
		await page.getByRole('option', { name: 'auth', exact: true }).click();
		await page.getByRole('combobox', { name: 'Tags', exact: true }).click();
		await page.getByRole('option', { name: 'mobile', exact: true }).click();
		await page.keyboard.press('Escape');
		await page.getByText('1 key', { exact: true }).waitFor();

		const params = new URL(page.url()).searchParams;

		assert.equal(params.get('q'), 'sign');
		assert.equal(params.get('translationState'), 'untranslated');
		assert.equal(params.get('languages'), 'fr');
		assert.equal(params.get('namespace'), 'auth');
		assert.equal(params.get('tags'), 'mobile');

		await page.getByRole('columnheader', { name: 'English (en)', exact: true }).waitFor({ state: 'detached' });
		await page.getByRole('columnheader', { name: 'Spanish (es)', exact: true }).waitFor({ state: 'detached' });
		await page.getByRole('link', { name: 'Edit auth / sign-in in French (fr)' }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await page.getByText('1 key', { exact: true }).waitFor();
		await page.getByRole('link', { name: 'Edit auth / sign-in in French (fr)' }).click();
		await page.getByLabel('Translation', { exact: true }).fill('Connexion');
		await page.getByRole('button', { name: 'Save translation' }).click();
		await page.getByText('No results match these filters', { exact: true }).waitFor();
		await page.getByText('0 keys', { exact: true }).waitFor();

		assert.equal(new URL(page.url()).searchParams.get('translationState'), 'untranslated');

		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Translation state' }).click();
		await page.getByRole('option', { name: 'Any state', exact: true }).click();
		await page.getByText('1 key', { exact: true }).waitFor();
		await page.getByRole('link', { name: 'Connexion', exact: true }).waitFor();
		await page.getByRole('combobox', { name: 'Translation state' }).click();
		await page.getByRole('option', { name: 'Translated', exact: true }).click();
		await page.waitForURL((url) => url.searchParams.get('translationState') === 'translated');
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('link', { name: 'Connexion', exact: true }).click();
		await page.getByRole('button', { name: 'Mark as reviewed' }).click();
		await page.getByText('0 keys', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Translation state' }).click();
		await page.getByRole('option', { name: 'Any state', exact: true }).click();
		await page.getByRole('combobox', { name: 'Namespace', exact: true }).click();
		await page.getByRole('option', { name: 'Any namespace', exact: true }).click();
		await page.getByRole('combobox', { name: 'Tags', exact: true }).click();
		await page.getByRole('option', { name: 'mobile', exact: true }).click();
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Languages', exact: true }).click();
		await page.getByRole('option', { name: 'English (en) (source)', exact: true }).click();
		await page.getByRole('option', { name: 'Spanish (es)', exact: true }).click();
		await page.keyboard.press('Escape');
		await page.getByLabel('Search').clear();
		await page.waitForURL(index);
		await page.getByText('4 keys', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Namespace', exact: true }).click();
		await page.getByRole('option', { name: 'No namespace', exact: true }).click();
		await page.getByText('1 key', { exact: true }).waitFor();

		assert.equal(new URL(page.url()).searchParams.get('namespace'), '');

		await page.getByRole('link', { name: 'root-key', exact: true }).waitFor();
		await page.goBack();
		await page.waitForURL(index);
		await page.getByText('4 keys', { exact: true }).waitFor();
	});

	test('opens a key from the translations table and edits it in a modal', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').create({ languageCode: 'en' });

		await visit(route('home'));

		const user = await createEditor(project);

		await browserContext.loginAs(user);

		const actor = await UserFactory.create();

		await sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in' }, actor });

		const showPage = await visit(route('projects.show', { projectId: project.id }));

		await showPage.getByRole('link', { name: 'English | English (en)' }).click();

		await showPage.assertUrlContains(`/projects/${project.id}/translations`);
		await showPage.assertTextContains('body', 'auth.title');

		const keyCell = showPage.getByRole('cell', { name: 'auth.title', exact: true });

		// const box = await keyCell.boundingBox();
		await keyCell.click(/* { position: { x: (box?.width ?? 0) - 4, y: (box?.height ?? 0) - 4 } } */);

		await showPage.assertNotExists(showPage.getByLabel('Source text'));

		await showPage.getByLabel('Key name').fill('auth.heading');
		await showPage.getByRole('button', { name: 'Save changes' }).click();

		await showPage.assertTextContains('body', 'auth.heading');
	});

	test('creates a key from the translations page', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').create({ languageCode: 'en' });

		await visit(route('home'));

		const user = await createEditor(project);

		await browserContext.loginAs(user);

		const indexPage = await visit(route('projects.translations.index', { projectId: project.id }));

		await indexPage.getByRole('button', { name: 'New key' }).click();
		await indexPage.getByLabel('Key name').fill('auth.title');
		await indexPage.getByLabel('Source text').fill('Sign in');
		await indexPage.getByRole('button', { name: 'Create key' }).click();

		await indexPage.assertTextContains('body', 'auth.title');
	});

	test('keeps loaded keys and filters through Back, Cancel, and Save', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);

		await sourceItemService.createKeys({
			project,
			inputs: Array.from({ length: 105 }, (_, index) => ({
				keyName: `key.${String(105 - index).padStart(3, '0')}`,
				sourceText: 'Source',
			})),
			actor: user,
		});
		await visit(route('home'));
		await browserContext.loginAs(user);

		const indexUrl = route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'fr' } });

		const page = await visit(indexUrl);

		const rows = page.getByRole('row');
		const target = page.getByRole('link', { name: 'Edit key.105 in French (fr)' });
		const firstPageEnd = page.getByRole('link', { name: 'key.050', exact: true });
		const secondPageEnd = page.getByRole('link', { name: 'key.100', exact: true });

		await firstPageEnd.waitFor();

		assert.equal(await rows.count(), 51);

		await firstPageEnd.scrollIntoViewIfNeeded();
		await secondPageEnd.waitFor();

		assert.equal(await rows.count(), 101);
		assert.equal(new URL(page.url()).search, '?languages=fr');

		await secondPageEnd.scrollIntoViewIfNeeded();
		await target.waitFor();

		assert.equal(await rows.count(), 106);
		assert.equal(new URL(page.url()).search, '?languages=fr');

		await target.scrollIntoViewIfNeeded();

		const scrollTop = await page.evaluate('window.scrollY');

		assert.isAbove(Number(scrollTop), 0);

		await target.click();
		await page.getByLabel('Translation', { exact: true }).waitFor();

		assert.equal(new URL(page.url()).search, '?languages=fr');

		await page.goBack();
		await page.waitForURL(indexUrl);
		await page.getByRole('dialog').waitFor({ state: 'hidden' });

		assert.equal(await rows.count(), 106);

		await target.click();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await page.waitForURL(indexUrl);
		await page.getByRole('dialog').waitFor({ state: 'hidden' });

		assert.equal(await page.evaluate('window.scrollY'), scrollTop);

		await target.click();
		await page.getByLabel('Translation', { exact: true }).fill('Traduction');
		await page.getByRole('button', { name: 'Save translation' }).click();
		await page.waitForURL(indexUrl);
		await page.getByRole('link', { name: 'Traduction', exact: true }).waitFor();

		assert.equal(await rows.count(), 106);
		assert.equal(await page.evaluate('window.scrollY'), scrollTop);
	});

	test('creates an Active key while staying on the filtered Archived list', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').create({ languageCode: 'en' });

		const user = await createEditor(project);

		await visit(route('home'));
		await browserContext.loginAs(user);

		const filters = { languages: 'en', state: 'archived' };
		const indexUrl = route('projects.translations.index', { projectId: project.id }, { qs: filters });

		const page = await visit(indexUrl);

		await page.getByRole('button', { name: 'New key' }).click();
		await page.getByLabel('Key name').fill('auth.title');
		await page.getByLabel('Source text').fill('Sign in');
		await page.getByRole('button', { name: 'Create key' }).click();
		await page.waitForURL(indexUrl);
		await page.getByText('Key created in Active').waitFor();
		await page.getByText('Nothing archived').waitFor();
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Key status' }).click();
		await page.getByRole('option', { name: 'Active', exact: true }).click();
		await page.getByRole('link', { name: 'auth.title', exact: true }).waitFor();

		assert.equal(new URL(page.url()).search, '?languages=en');
	});

	test('archives and trashes keys through the row menu while retaining language filters', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'fr' } }),
		);
		const actions = page.getByRole('button', { name: 'Actions for title' });

		await actions.click();
		await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();

		const archive = page.getByRole('button', { name: 'Archive key' });

		assert.isTrue(await archive.isDisabled());

		await page.getByLabel('Archive reason').fill('Replaced by new copy');
		await archive.click();
		await actions.waitFor({ state: 'detached' });

		assert.equal(new URL(page.url()).search, '?languages=fr');

		await item.refresh();
		await item.load('keyMetadata');

		assert.equal(item.lifecycleState, 'archived');
		assert.equal(item.keyMetadata.archiveReason, 'Replaced by new copy');

		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Key status' }).click();
		await page.getByRole('option', { name: 'Archived', exact: true }).click();
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('button', { name: 'Restore', exact: true }).click();
		await page.getByRole('button', { name: 'Restore', exact: true }).waitFor({ state: 'detached' });
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Key status' }).click();
		await page.getByRole('option', { name: 'Active', exact: true }).click();
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await actions.click();
		await page.getByRole('menuitem', { name: 'Move to trash' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Move to trash' }).click();
		await actions.waitFor({ state: 'detached' });
		await item.refresh();

		assert.equal(item.lifecycleState, 'trashed');
	});

	test('returns from a direct editor link and restores a key within the filtered Archived list', async ({
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});

		await sourceItemService.archiveKey({ sourceItem: item, reason: 'No longer used', actor: user });
		await visit(route('home'));
		await browserContext.loginAs(user);

		const filters = { languages: 'fr', state: 'archived' };

		const page = await visit(route('projects.keys.edit', { projectId: project.id, id: item.id }, { qs: filters }));

		await page.getByRole('dialog').getByText('auth.title', { exact: true }).waitFor();
		await page.keyboard.press('Escape');
		await page.waitForURL(route('projects.translations.index', { projectId: project.id }, { qs: filters }));
		await page.getByRole('button', { name: 'Restore', exact: true }).click();
		await page.getByText('Nothing archived').waitFor();
		await page.waitForURL(route('projects.translations.index', { projectId: project.id }, { qs: filters }));
	});

	test('edits a target-language translation from the translations table', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createEditor(project);

		await browserContext.loginAs(user);

		const actor = await UserFactory.create();

		await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 5 },
			actor,
		});

		const indexPage = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'en,fr' } }),
		);

		await indexPage.getByRole('link', { name: 'Edit auth.title in French (fr)' }).click();
		await indexPage.getByLabel('Translation', { exact: true }).fill('Se connecter');

		await indexPage.assertTextContains('body', 'characters over the limit');

		await indexPage.getByRole('button', { name: 'Save translation' }).click();

		await indexPage.assertTextContains('body', 'Se connecter');
		await indexPage.assertNotVisible('.im-dialog');
	});

	test('rejects a stale source edit submitted from the translation dialog', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);

		await sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in' }, actor: user });

		const projects = await app.container.make(ProjectService);

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		await page.getByRole('link', { name: 'Sign in', exact: true }).click();
		await page.getByRole('textbox', { name: 'Source text' }).fill('Stale source text');

		await projects.setDefaultLanguage(project, 'fr');
		await page.getByRole('button', { name: 'Save source text' }).click();

		await page
			.getByRole('dialog')
			.getByText('The project’s default language changed. Reopen the editor before submitting again.')
			.waitFor();

		const draft = page.getByRole('textbox', { name: 'Source text' });

		await draft.waitFor();

		assert.equal(await draft.inputValue(), 'Stale source text');

		const expectedLanguage = page.locator('input[name="expectedDefaultLanguage"]');
		const save = page.getByRole('button', { name: 'Save source text' });

		if (await save.isVisible()) {
			assert.equal(await expectedLanguage.inputValue(), 'en');
		}
	});

	test('keeps a conflicting draft available while loading the latest values', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update', 'translation.review'], project);
		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});

		await createFRTranslation(key, { text: 'Titre original' });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		await page.getByRole('link', { name: 'Titre original', exact: true }).click();

		const draft = page.getByRole('textbox', { name: 'Translation', exact: true });
		const review = page.getByRole('button', { name: 'Mark as reviewed' });

		await draft.fill('Mon brouillon');

		assert.isTrue(await review.isDisabled());

		const translations = await app.container.make(TranslationService);

		await translations.update({ project, sourceItem: key, languageCode: 'fr', text: 'Titre concurrent', actor: user });

		await page.getByRole('button', { name: 'Save translation' }).click();

		const load = page.getByRole('button', { name: 'Load latest values' });

		await load.waitFor();

		assert.equal(await draft.inputValue(), 'Mon brouillon');
		assert.isTrue(await page.getByRole('button', { name: 'Save translation' }).isDisabled());

		await load.click();

		const previous = page.getByRole('textbox', { name: 'Previous draft' });

		await previous.waitFor();

		assert.equal(await previous.inputValue(), 'Mon brouillon');
		assert.equal(await draft.inputValue(), 'Titre concurrent');

		await draft.fill('Titre fusionné');
		await page.getByRole('button', { name: 'Save translation' }).click();
		await page.getByRole('link', { name: 'Titre fusionné', exact: true }).waitFor();
	});

	test('refreshes editor columns when a successful change follows a language removal', async ({
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);

		await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor: user });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).waitFor();
		await page.getByRole('link', { name: 'title', exact: true }).click();
		await page.getByLabel('Key name').fill('title.updated');

		const projects = await app.container.make(ProjectService);

		await projects.removeLanguage(project, 'fr');

		await page.getByRole('button', { name: 'Save changes' }).click();
		await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).waitFor({ state: 'detached' });
		await page.getByRole('link', { name: 'title.updated', exact: true }).waitFor();
	});

	test('pauses stale pagination and retries with the current language columns', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);

		await sourceItemService.createKeys({
			project,
			inputs: Array.from({ length: 55 }, (_, index) => ({
				keyName: `key.${String(index + 1).padStart(3, '0')}`,
				sourceText: 'Source',
			})),
			actor: user,
		});

		await visit(route('home'));
		await browserContext.loginAs(user);

		const path = route('projects.translations.index', { projectId: project.id });
		const page = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'en,fr' } }),
		);
		const firstPageEnd = page.getByRole('link', { name: 'key.050', exact: true });

		await firstPageEnd.waitFor();

		const projects = await app.container.make(ProjectService);

		await projects.removeLanguage(project, 'fr');

		let resetAttempts = 0;
		let paginationAttempts = 0;

		await page.route(
			(url) => url.pathname === path,
			async (intercept) => {
				const request = intercept.request();

				if (new URL(request.url()).searchParams.has('before')) {
					paginationAttempts += 1;
				}

				if (request.headers()['x-inertia-reset']?.includes('keys')) {
					resetAttempts += 1;

					if (resetAttempts === 1) {
						await intercept.abort();

						return;
					}
				}

				await intercept.continue();
			},
		);

		await firstPageEnd.scrollIntoViewIfNeeded();

		const retry = page.getByRole('button', { name: 'Retry refresh' });

		await retry.waitFor();

		assert.equal(paginationAttempts, 1);
		assert.equal(await page.getByRole('row').count(), 51);

		await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).waitFor();
		await retry.click();
		await page.getByRole('columnheader', { name: 'French (fr)', exact: true }).waitFor({ state: 'detached' });

		assert.equal(resetAttempts, 2);
		assert.equal(new URL(page.url()).searchParams.get('languages'), 'en,fr');

		await firstPageEnd.scrollIntoViewIfNeeded();
		await page.getByRole('link', { name: 'key.055', exact: true }).waitFor();

		assert.equal(await page.getByRole('row').count(), 56);
	});

	test('distinguishes namespaced keys in the existing key column and in their dialogs', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);

		await sourceItemService.createKeys({
			project,
			inputs: [
				{ keyName: 'title', namespace: 'cart', sourceText: 'Cart title' },
				{ keyName: 'title', namespace: 'account', sourceText: 'Account title' },
				{ keyName: 'title', sourceText: 'Default title' },
			],
			actor: user,
		});

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		assert.equal(await page.getByRole('columnheader').count(), 4);

		await page.getByRole('link', { name: 'title', exact: true }).waitFor();
		await page.getByRole('link', { name: /title Namespace: account/ }).waitFor();
		await page.getByRole('link', { name: /title Namespace: cart/ }).click();

		const dialog = page.getByRole('dialog');

		await dialog.getByLabel('Namespace', { exact: true }).waitFor();

		assert.equal(await dialog.getByLabel('Namespace', { exact: true }).inputValue(), 'cart');

		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await page.getByRole('link', { name: 'Edit cart / title in French (fr)', exact: true }).click();
		await dialog.getByText('Namespace: cart').waitFor();
		await dialog.getByRole('heading', { name: 'Translate title' }).waitFor();
	});

	test('keeps collapsible namespace headings sticky across loaded pages', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project
			.related('languages')
			.createMany(['en', 'fr', 'es', 'de', 'it', 'ja', 'nl'].map((languageCode) => ({ languageCode })));

		const user = await createEditor(project);
		const created = await sourceItemService.createKeys({
			project,
			inputs: Array.from({ length: 115 }, (_, index) => ({
				keyName: `key.${String(index + 1).padStart(3, '0')}`,
				namespace: index % 2 === 0 ? 'account' : 'cart',
				sourceText: 'Source',
			})),
			actor: user,
		});
		const items = created.values().toArray();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));
		const cart = page.getByRole('button', { name: 'cart', exact: true });
		const account = page.getByRole('button', { name: 'account', exact: true });

		await account.waitFor();

		assert.equal(await account.getAttribute('aria-expanded'), 'true');
		assert.equal(await page.getByRole('region', { name: 'Current namespace' }).count(), 0);

		const movedKey = page.getByRole('link', { name: 'key.001 Namespace: account', exact: true });
		await movedKey.click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Namespace', { exact: true }).fill('cart');
		await dialog.getByRole('button', { name: 'Save changes' }).click();
		await movedKey.waitFor({ state: 'detached' });
		assert.equal(await cart.count(), 0);

		await page.getByRole('link', { name: 'key.099 Namespace: account', exact: true }).scrollIntoViewIfNeeded();
		await page.getByRole('link', { name: 'key.082 Namespace: cart', exact: true }).scrollIntoViewIfNeeded();
		await page.getByRole('link', { name: 'key.114 Namespace: cart', exact: true }).waitFor();
		assert.equal(await page.locator('[data-editor-row]').count(), 115);
		assert.equal(
			await page.locator('[data-editor-row][data-namespace="cart"]').first().getAttribute('id'),
			`editor-row-${items[0].id}`,
		);

		const headings = page.locator('[data-editor-namespace-heading]');

		assert.equal(await headings.count(), 2);
		assert.equal(await headings.nth(0).getAttribute('data-editor-namespace-heading'), 'account');
		assert.equal(await headings.nth(1).getAttribute('data-editor-namespace-heading'), 'cart');

		const cartHeading = headings.filter({ hasText: 'cart' });

		await page.evaluate(`(() => {
			window.scrollTo(0, 0);
			window.scrollTo(0, document.querySelector('[data-editor-namespace-heading="cart"]').getBoundingClientRect().top - 180);
		})()`);

		const headingPosition = await cartHeading.boundingBox();

		assert.closeTo(headingPosition?.y ?? -100, 180, 1);
		assert.equal(await cart.getAttribute('aria-expanded'), 'true');

		const scrollTargets = [65, 61, 94, 90, 61, 94].map((number) => `editor-row-${items[number - 1].id}`);
		const stickyPositions = await page.evaluate(
			`${JSON.stringify(scrollTargets)}.map((id) => {
				const row = document.getElementById(id);

				window.scrollTo(0, window.scrollY + row.getBoundingClientRect().top - 100);

				const heading = document.elementFromPoint(row.getBoundingClientRect().left + 10, 4)
					?.closest('[data-editor-namespace-heading]');

				return { namespace: heading?.dataset.editorNamespaceHeading, top: heading?.getBoundingClientRect().top };
			})`,
		);

		assert.deepEqual(
			stickyPositions,
			['account', 'account', 'cart', 'cart', 'account', 'cart'].map((namespace) => ({ namespace, top: 0 })),
		);

		const target = page.getByRole('link', { name: 'key.094 Namespace: cart', exact: true });

		await cart.click();
		await target.waitFor({ state: 'hidden' });

		assert.equal(await cart.getAttribute('aria-expanded'), 'false');

		await cart.press('Enter');
		await target.waitFor();

		assert.equal(await cart.getAttribute('aria-expanded'), 'true');
		assert.equal(await headings.filter({ hasText: 'cart' }).count(), 1);

		await page.setViewportSize({ width: 375, height: 480 });

		const narrowTarget = `editor-row-${items[93].id}`;
		const narrowPosition = await page.evaluate(`(() => {
			const row = document.getElementById(${JSON.stringify(narrowTarget)});

			window.scrollTo(document.documentElement.scrollWidth, window.scrollY + row.getBoundingClientRect().top - 100);

			const heading = document.querySelector('[data-editor-namespace-heading="cart"]');

			return {
				scrolledHorizontally: window.scrollX > 0,
				top: heading?.getBoundingClientRect().top,
				labelLeft: heading?.querySelector('button > span')?.getBoundingClientRect().left,
			};
		})()`);

		assert.deepEqual(narrowPosition, { scrolledHorizontally: true, top: 0, labelLeft: 8 });
	});

	test('retains the draft when the open language is removed before its first save', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);

		await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor: user });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		await page.getByRole('link', { name: 'Edit title in French (fr)' }).click();

		const draft = page.getByRole('textbox', { name: 'Translation', exact: true });

		await draft.fill('Mon brouillon');

		const projects = await app.container.make(ProjectService);

		await projects.removeLanguage(project, 'fr');

		await page.getByRole('button', { name: 'Save translation' }).click();
		await page.getByRole('button', { name: 'Load latest values' }).click();

		const previous = page.getByRole('textbox', { name: 'Previous draft' });

		await previous.waitFor();

		assert.equal(await previous.inputValue(), 'Mon brouillon');
		assert.isFalse(await page.getByRole('button', { name: 'Save translation' }).isVisible());
	});

	test('edits source text from the translations table', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createEditor(project);

		await browserContext.loginAs(user);

		const actor = await UserFactory.create();

		await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 5 },
			actor,
		});

		const indexPage = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'en,fr' } }),
		);

		const sourceCell = indexPage.getByRole('cell', { name: /^Sign in/ });
		const sourceBox = await sourceCell.boundingBox();

		await sourceCell.click({
			position: {
				x: Math.max((sourceBox?.width ?? 16) - 8, 1),
				y: Math.max((sourceBox?.height ?? 16) - 8, 1),
			},
		});
		await indexPage.getByRole('textbox', { name: 'Source text' }).fill('Log in');
		await indexPage.getByRole('button', { name: 'Save source text' }).click();

		await indexPage.assertTextContains('body', 'Log in');
		await indexPage.assertNotVisible('.im-dialog');
	});

	test('preserves stored line endings when confirming an outdated translation', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});
		const text = 'Titre\r\nDeuxième ligne';

		const translation = await createFRTranslation(item, { text, state: 'reviewed' });

		await sourceItemService.updateSourceText({
			project,
			sourceItem: item,
			newText: 'New title',
			actor: user,
			options: { minorChange: false },
		});

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));
		const link = page.getByRole('link', { name: 'Titre Deuxième ligne', exact: true });

		await link.click();
		await page.getByRole('button', { name: 'Confirm unchanged translation' }).click();
		await page.getByRole('dialog').waitFor({ state: 'detached' });
		await page.getByRole('cell').filter({ has: link }).getByLabel('Translated', { exact: true }).waitFor();

		await translation.refresh();

		assert.equal(translation.text, text);

		const version = await translation
			.related('versions')
			.query()
			.where('versionNumber', translation.versionNumber)
			.firstOrFail();

		assert.equal(version.reason, 'Unchanged translation confirmed');
	});

	test('preserves stored line endings and approval when saving unchanged text', async ({
		assert,
		visit,
		route,
		browserContext,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createEditor(project);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});
		const text = 'Titre\r\nDeuxième ligne';
		const translation = await createFRTranslation(item, { text, state: 'approved' });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));
		const link = page.getByRole('link', { name: 'Titre Deuxième ligne', exact: true });
		const dialog = page.getByRole('dialog');
		const save = dialog.getByRole('button', { name: 'Save translation' });

		await link.click();
		await save.click();
		await dialog.waitFor({ state: 'detached' });
		await link.click();

		const field = dialog.getByLabel('Translation', { exact: true });

		await field.fill('Temporary draft');
		await field.fill('Titre\nDeuxième ligne');
		await save.click();
		await dialog.waitFor({ state: 'detached' });

		await translation.refresh();

		assert.equal(translation.text, text);
		assert.equal(translation.state, 'approved');
		assert.equal(translation.versionNumber, 1);
	});

	test('reviews and approves a translation from the editor modal', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const reviewer = await createUserWithGrants(['project.view', 'translation.review', 'translation.approve'], project);

		await browserContext.loginAs(reviewer);

		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await createFRTranslation(sourceItem);

		const indexPage = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'en,fr' } }),
		);

		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();

		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		const markReviewed = indexPage.getByRole('button', { name: 'Mark as reviewed' });

		await markReviewed.waitFor();

		await indexPage.assertNotVisible('button:text-is("Approve")');
		await indexPage.assertNotVisible('button:text-is("Request changes")');

		await markReviewed.click();

		await indexPage.assertNotVisible('.im-dialog');

		const reviewedCell = indexPage.getByRole('cell', { name: /Se connecter/ });

		await reviewedCell.getByLabel('Reviewed').hover();

		await indexPage.assertTextContains('body', 'Reviewed');

		const reviewedBox = await reviewedCell.boundingBox();

		await reviewedCell.click({
			position: {
				x: Math.max((reviewedBox?.width ?? 16) - 8, 1),
				y: Math.max((reviewedBox?.height ?? 16) - 8, 1),
			},
		});
		await indexPage.getByRole('button', { name: 'Request changes' }).waitFor();

		await indexPage.assertNotVisible('button:text-is("Mark as reviewed")');

		await indexPage.getByRole('button', { name: 'Approve' }).click();

		await indexPage.assertNotVisible('.im-dialog');

		await reviewedCell.getByLabel('Approved').hover();

		await indexPage.assertTextContains('body', 'Approved');
	});

	test('keeps long translation content scrollable within the viewport', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createEditor(project);

		await browserContext.loginAs(user);

		const actor = await UserFactory.create();
		const sourceText = 'A long source sentence that should remain readable within the translation editor. '.repeat(40);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText },
			actor,
		});

		const translations = await app.container.make(TranslationService);
		const previousText = 'Previous translation. '.repeat(80);

		await translations.update({ project, sourceItem, languageCode: 'fr', text: previousText, actor: user });
		await translations.update({ project, sourceItem, languageCode: 'fr', text: 'Se connecter', actor: user });

		const indexPage = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'fr' } }),
		);

		await indexPage.setViewportSize({ width: 375, height: 480 });

		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();

		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		const textarea = indexPage.getByLabel('Translation', { exact: true });

		const longDraft = Array.from({ length: 60 }, (_, index) => `Line ${index + 1}: a long translation draft`).join(
			'\n',
		);

		await textarea.fill(longDraft);

		const dialog = indexPage.getByRole('dialog');
		const panelSize = await dialog.evaluate((panel) => {
			const element = panel as { clientWidth: number; clientHeight: number };

			return { width: element.clientWidth, height: element.clientHeight };
		});
		const panelBounds = await dialog.boundingBox();

		if (panelBounds === null) {
			throw new Error('Panel bounding box is null');
		}

		assert.isTrue(panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= 375);
		assert.isTrue(panelBounds.y >= 0 && panelBounds.y + panelBounds.height <= 480);
		assert.isTrue(panelBounds.height <= 448);

		const panelIsScrollable = await indexPage.getByRole('tabpanel', { name: 'Editor' }).evaluate((panel) => {
			const element = panel as { clientHeight: number; scrollHeight: number };

			return element.scrollHeight > element.clientHeight;
		});

		assert.isTrue(panelIsScrollable);

		const textareaBounds = await textarea.boundingBox();

		if (textareaBounds === null) {
			throw new Error('Textarea bounding box is null');
		}

		assert.isTrue(textareaBounds.height <= 200);

		const saveButton = indexPage.getByRole('button', { name: 'Save translation' });

		await saveButton.scrollIntoViewIfNeeded();

		assert.isTrue(await saveButton.isVisible());

		await indexPage.getByRole('tab', { name: 'History' }).click();

		const restore = indexPage.getByRole('button', { name: 'Restore version 1' });

		await restore.waitFor();

		assert.isTrue(await restore.isDisabled());

		const history = indexPage.getByRole('tabpanel', { name: 'History' });
		const latestVersion = history.getByRole('button', { name: /^Version 2\b/ });

		assert.equal(await latestVersion.getAttribute('aria-expanded'), 'false');
		assert.isFalse(
			await history.evaluate((panel) => {
				const element = panel as { clientHeight: number; scrollHeight: number };
				return element.scrollHeight > element.clientHeight;
			}),
		);

		await latestVersion.focus();
		await indexPage.keyboard.press('Enter');

		assert.equal(await latestVersion.getAttribute('aria-expanded'), 'true');

		await history.locator('del').first().waitFor();

		assert.isTrue(
			await history.evaluate((panel) => {
				const element = panel as { clientHeight: number; scrollHeight: number };
				return element.scrollHeight > element.clientHeight;
			}),
		);

		const historySize = await dialog.evaluate((panel) => {
			const element = panel as { clientWidth: number; clientHeight: number };
			return { width: element.clientWidth, height: element.clientHeight };
		});

		assert.deepEqual(historySize, panelSize);

		await latestVersion.focus();
		await indexPage.keyboard.press('Enter');

		assert.equal(await latestVersion.getAttribute('aria-expanded'), 'false');

		await history.locator('del').first().waitFor({ state: 'hidden' });
		await indexPage.getByRole('tab', { name: 'Editor' }).click();

		assert.equal(await textarea.inputValue(), longDraft);

		await textarea.fill('Se connecter');
		await indexPage.getByRole('tab', { name: 'History' }).click();
		await restore.click();
		await indexPage.getByRole('dialog').waitFor({ state: 'detached' });
		await indexPage.getByRole('link', { name: /Previous translation/ }).waitFor();
	});

	test('closes the editor modal after requesting changes', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const reviewer = await createUserWithGrants(['project.view', 'translation.review'], project);

		await browserContext.loginAs(reviewer);

		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await createFRTranslation(sourceItem, { state: 'reviewed' });

		const indexPage = await visit(
			route('projects.translations.index', { projectId: project.id }, { qs: { languages: 'fr' } }),
		);

		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();

		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		await indexPage.getByRole('button', { name: 'Request changes' }).click();

		await indexPage.assertNotVisible('.im-dialog');

		await targetCell.getByLabel('Translated').hover();

		await indexPage.assertTextContains('body', 'Translated');
	});
});
