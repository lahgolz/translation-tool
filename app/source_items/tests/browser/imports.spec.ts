// oxlint-disable unbound-method

import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createUserWithGrants } from '#test-helpers/grants';

import Translation from '../../models/translation.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const sourceItemService = await app.container.make(SourceItemService);
const translationService = await app.container.make(TranslationService);

function jsonFile(name: string, content: unknown) {
	return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) };
}

async function setupImport() {
	const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

	await project
		.related('languages')
		.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);
	await project.load('languages');

	const actor = await UserFactory.create();
	const user = await createUserWithGrants(['project.view', 'translation.import'], project);
	const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });

	await sourceItemService.createKey({
		project,
		data: { keyName: 'pay', namespace: 'checkout', sourceText: 'Pay' },
		actor,
	});

	await translationService.update({ project, sourceItem: key, languageCode: 'fr', text: 'Titre', actor });
	await translationService.reviewDecision({ decision: 'review', project, sourceItem: key, languageCode: 'fr', actor });

	return { project, user, key, actor };
}

test.group('Translation import (browser)', () => {
	test('uploads, maps, resolves conflicts, applies, and opens the full translation list', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, user, key } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.show', { projectId: project.id }));

		await page.getByRole('link', { name: 'Import', exact: true }).click();

		await page.assertVisible(page.getByRole('heading', { name: 'Upload files' }));
		assert.equal(await page.evaluate('document.activeElement?.textContent'), 'Upload files');

		await page
			.getByLabel('Files', { exact: true })
			.setInputFiles([
				jsonFile('fr.json', { title: 'Titre modifié', fresh: 'Frais' }),
				jsonFile('pt.json', { fresh: 'Frisch' }),
			]);

		await page.assertVisible(page.getByRole('combobox', { name: 'Language for fr.json' }));
		await page.assertNotVisible(page.getByRole('columnheader', { name: 'Detected' }));
		await page.assertDisabled(page.getByRole('button', { name: 'Preview changes' }));
		await page.assertTextContains(page.getByRole('row', { name: /pt\.json/ }), 'is not a project language');

		const namespace = page.getByRole('combobox', { name: 'Namespace for fr.json' });

		await namespace.fill('billing');
		await page.getByRole('option', { name: 'Create “billing”' }).click();

		assert.equal(await namespace.inputValue(), 'billing');

		await page.getByRole('combobox', { name: 'Namespace for pt.json' }).click();

		await page.assertVisible(page.getByRole('option', { name: /billing/ }));

		await page.keyboard.press('Escape');

		await namespace.fill('');
		await namespace.click();
		await page.getByRole('option', { name: 'checkout', exact: true }).click();

		assert.equal(await namespace.inputValue(), 'checkout');

		await namespace.fill('');
		await namespace.press('Tab');

		assert.equal(await namespace.inputValue(), '');

		await page.getByRole('combobox', { name: 'Language for pt.json' }).click();
		await page.getByRole('option', { name: 'German | Deutsch (de)', exact: true }).click();
		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertVisible(page.getByRole('heading', { name: 'Review changes' }));
		await page.assertVisible(page.getByRole('heading', { name: 'Conflicts (1)' }));
		await page.assertDisabled(page.getByRole('button', { name: 'Apply import' }));

		const skip = page.getByRole('button', { name: 'Skip', exact: true });
		const overwrite = page.getByRole('button', { name: 'Overwrite', exact: true });

		assert.equal(await skip.getAttribute('aria-pressed'), 'false');
		assert.equal(await overwrite.getAttribute('aria-pressed'), 'false');

		await skip.click();

		assert.equal(await skip.getAttribute('aria-pressed'), 'true');

		await overwrite.click();

		assert.equal(await overwrite.getAttribute('aria-pressed'), 'true');
		assert.equal(await skip.getAttribute('aria-pressed'), 'false');
		await page.assertDisabled(page.getByRole('button', { name: 'Apply import' }));
		await page.assertNotVisible(page.getByLabel('Import counts'));

		await page.route('**/import/preview', async (request) => request.abort());
		await page.getByRole('button', { name: 'Refresh preview' }).click();

		await page.assertVisible(page.getByText('Could not reach the server.', { exact: false }));
		await page.assertDisabled(page.getByRole('button', { name: 'Apply import' }));

		await page.unroute('**/import/preview');

		await page.getByRole('button', { name: 'Back' }).click();

		await page.assertVisible(page.getByRole('heading', { name: 'Upload files' }));
		await page.assertTextContains(page.getByRole('combobox', { name: 'Language for pt.json' }), 'German');

		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertVisible(page.getByRole('heading', { name: 'Review changes' }));
		assert.equal(
			await page.getByRole('button', { name: 'Overwrite', exact: true }).getAttribute('aria-pressed'),
			'true',
		);

		await page.getByRole('button', { name: 'Apply import' }).click();
		await page.waitForURL(route('projects.translations.index', { projectId: project.id }));

		const french = await Translation.query().where('sourceItemId', key.id).where('languageCode', 'fr').firstOrFail();

		assert.equal(french.text, 'Titre modifié');
		assert.equal(new URL(page.url()).search, '');
		await page.assertVisible(page.getByRole('cell', { name: 'pay Namespace: checkout', exact: true }));
		await page.assertVisible(page.getByText('Frisch'));
		await page.assertVisible(page.getByText('Titre modifié'));
	});

	test('mapping errors can be corrected without selecting the files again', async ({
		visit,
		route,
		browserContext,
	}) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page
			.getByLabel('Files', { exact: true })
			.setInputFiles([jsonFile('fr.json', { first: 'Premier' }), jsonFile('de.json', { second: 'Zweiter' })]);
		await page.getByRole('combobox', { name: 'Language for de.json' }).click();
		await page.getByRole('option', { name: 'French | Français (fr)', exact: true }).click();
		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertVisible(page.getByText('Errors block this import'));
		await page.assertDisabled(page.getByRole('button', { name: 'Apply import' }));

		await page.getByRole('button', { name: 'Back', exact: true }).click();
		await page.getByRole('combobox', { name: 'Language for de.json' }).click();
		await page.getByRole('option', { name: 'German | Deutsch (de)', exact: true }).click();
		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertNotVisible(page.getByText('Errors block this import'));
		await page.assertNotDisabled(page.getByRole('button', { name: 'Apply import' }));
	});

	test('source overwrite counts require a fresh preview after each decision', async ({
		visit,
		route,
		browserContext,
	}) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('en.json', { title: 'New title' }));
		await page.getByRole('button', { name: 'Preview changes' }).click();

		const counts = page.getByRole('definition').locator('..');
		const apply = page.getByRole('button', { name: 'Apply import' });

		await page.assertTextContains(counts.filter({ hasText: 'Review invalidations' }), '0');

		await page.getByRole('button', { name: 'Overwrite', exact: true }).click();

		await page.assertDisabled(apply);
		await page.assertNotVisible(page.getByLabel('Import counts'));

		await page.getByRole('button', { name: 'Refresh preview' }).click();

		await page.assertNotDisabled(apply);
		await page.assertTextContains(counts.filter({ hasText: 'Review invalidations' }), '1');
		await page.assertTextContains(counts.filter({ hasText: 'Unresolved conflicts' }), '0');

		await page.getByRole('button', { name: 'Skip', exact: true }).click();

		await page.assertDisabled(apply);

		await page.getByRole('button', { name: 'Refresh preview' }).click();

		await page.assertVisible(page.getByText('Nothing to import: every entry is unchanged or skipped.'));
		await page.assertTextContains(counts.filter({ hasText: 'Review invalidations' }), '0');
		await page.assertDisabled(apply);
	});

	test('changes mode without carrying an earlier overwrite decision', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('en.json', { title: 'Replacement' }));
		await page.getByRole('button', { name: 'Preview changes' }).click();

		const overwrite = page.getByRole('button', { name: 'Overwrite', exact: true });

		await overwrite.click();
		await page.getByRole('button', { name: 'Refresh preview' }).click();

		await page.assertNotDisabled(page.getByRole('button', { name: 'Apply import' }));

		await page.getByRole('button', { name: 'Back', exact: true }).click();
		await page.locator('#import-mode').click();
		await page.getByRole('option', { name: 'Update existing', exact: false }).click();
		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertVisible(overwrite);
		assert.equal(await overwrite.getAttribute('aria-pressed'), 'false');
		await page.assertDisabled(page.getByRole('button', { name: 'Apply import' }));
	});

	test('reconfirms stale conflicts and retries a malformed apply reply without navigating', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, user, key, actor } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('en.json', { title: 'Replacement' }));
		await page.getByRole('combobox', { name: 'Language for en.json' }).waitFor();

		const previewRequest = page.waitForResponse(`**/projects/${project.id}/import/preview`);

		await page.getByRole('button', { name: 'Preview changes' }).click();

		const previewResponse = await previewRequest;
		const preview = await previewResponse.json();

		await page.getByRole('button', { name: 'Back', exact: true }).click();

		preview.rows[0].invalidates[0].finalState = 'invalid';

		await page.route(
			`**/projects/${project.id}/import/preview`,
			async (request) => request.fulfill({ json: preview }),
			{ times: 1 },
		);
		await page.getByRole('button', { name: 'Preview changes' }).click();
		await page.assertVisible(page.getByText('The server returned an unexpected import response.'));
		await page.getByRole('button', { name: 'Preview changes' }).click();

		const overwrite = page.getByRole('button', { name: 'Overwrite', exact: true });
		const refresh = page.getByRole('button', { name: 'Refresh preview' });
		const apply = page.getByRole('button', { name: 'Apply import' });

		await overwrite.click();
		await sourceItemService.updateKey({
			project,
			sourceItem: key,
			data: { keyName: 'old-title' },
			actor,
			permissions: { canRename: true, canEditMetadata: false },
		});

		const replacement = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor,
		});

		await translationService.update({ project, sourceItem: replacement, languageCode: 'fr', text: 'Titre', actor });
		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem: replacement,
			languageCode: 'fr',
			actor,
		});
		await refresh.click();

		await page.assertVisible(page.getByText('Review the refreshed conflicts before applying.', { exact: false }));
		assert.equal(await overwrite.getAttribute('aria-pressed'), 'false');
		await page.assertDisabled(apply);

		await overwrite.click();
		await refresh.click();

		await page.assertNotDisabled(apply);

		await sourceItemService.updateSourceText({
			project,
			sourceItem: replacement,
			newText: 'Concurrent edit',
			actor,
			options: { minorChange: false },
		});
		await apply.click();

		await page.assertVisible(page.getByText('Translations changed since this preview.', { exact: false }));
		assert.equal(await overwrite.getAttribute('aria-pressed'), 'false');
		await page.assertDisabled(apply);
		await page.assertVisible(page.getByText('Concurrent edit', { exact: true }));

		await overwrite.click();
		await refresh.click();

		await page.assertNotDisabled(apply);

		await page.route(
			`**/projects/${project.id}/import`,
			async (request) => request.fulfill({ json: { unexpected: true } }),
			{ times: 1 },
		);
		await apply.click();

		await page.assertVisible(page.getByText('The server returned an unexpected import response.', { exact: false }));
		assert.equal(await overwrite.getAttribute('aria-pressed'), 'true');
		await page.assertNotDisabled(apply);

		await apply.click();
		await page.waitForURL(route('projects.translations.index', { projectId: project.id }));
	});

	test('structural errors block until the offending file is removed', async ({ visit, route, browserContext }) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page
			.getByLabel('Files', { exact: true })
			.setInputFiles([
				jsonFile('fr.json', { title: 'Titre' }),
				{ name: 'de.json', mimeType: 'application/json', buffer: Buffer.from('{"title": ["Titel"]}') },
			]);

		await page.assertVisible(page.getByText('"title" is an array.', { exact: false }));
		await page.assertDisabled(page.getByRole('button', { name: 'Preview changes' }));

		await page.getByRole('button', { name: 'Remove de.json' }).click();

		await page.assertVisible(page.getByRole('combobox', { name: 'Language for fr.json' }));

		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertVisible(page.getByText('Nothing to import', { exact: false }));
		await page.assertDisabled(page.getByRole('button', { name: 'Apply import' }));
	});

	test('blocks oversized selections locally and lets users remove the offending file', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		let requests = 0;

		await page.route(`**/projects/${project.id}/import/preview`, async (request) => {
			requests += 1;
			await request.continue();
		});
		await page
			.getByLabel('Files', { exact: true })
			.setInputFiles([
				jsonFile('fr.json', { title: 'Titre' }),
				{ name: 'oversized.json', mimeType: 'application/json', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
			]);

		await page.assertVisible(page.getByText('Uploads must total 10 MiB or less.'));
		assert.equal(requests, 0);

		await page.getByRole('button', { name: 'Remove oversized.json' }).click();

		await page.assertVisible(page.getByRole('combobox', { name: 'Language for fr.json' }));
		assert.equal(requests, 1);
	});

	test('retries the initial upload request using the selected files', async ({ visit, route, browserContext }) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page.route('**/import/preview', async (request) => request.abort());
		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('fr.json', { fresh: 'Frais' }));

		await page.assertVisible(page.getByText('Could not reach the server.', { exact: false }));

		await page.unroute('**/import/preview');
		await page.getByRole('button', { name: 'Retry reading files' }).click();

		await page.assertVisible(page.getByRole('combobox', { name: 'Language for fr.json' }));

		await page.getByRole('button', { name: 'Preview changes' }).click();

		await page.assertVisible(page.getByText('New (1)', { exact: true }));
	});

	test('renders groups only when opened and allows inspecting every page', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, user } = await setupImport();

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");

		const entries = Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`fresh${index}`, `Value ${index}`]));

		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('fr.json', entries));
		await page.getByRole('button', { name: 'Preview changes' }).click();

		const groupTrigger = page.getByText('New (201)', { exact: true });

		await page.assertVisible(groupTrigger);
		assert.equal(await page.getByRole('table').count(), 0);

		await groupTrigger.click();

		await page.assertVisible(page.getByRole('cell', { name: 'fresh0', exact: false }));
		assert.equal(await page.locator('tbody tr').count(), 200);
		await page.assertDisabled(page.getByRole('button', { name: 'Previous page' }));

		await page.getByRole('button', { name: 'Next page' }).click();

		await page.assertVisible(page.getByRole('cell', { name: 'fresh200', exact: false }));
		assert.equal(await page.locator('tbody tr').count(), 1);
		await page.assertDisabled(page.getByRole('button', { name: 'Next page' }));

		await page.getByRole('button', { name: 'Previous page' }).click();

		await page.assertVisible(page.getByRole('cell', { name: 'fresh0', exact: false }));

		await groupTrigger.click();
		await page.getByRole('table').waitFor({ state: 'detached' });

		assert.equal(await page.getByRole('table').count(), 0);
	});

	test('keeps conflict decisions when moving between pages', async ({ visit, route, browserContext, assert }) => {
		const { project, user, actor } = await setupImport();
		const entries: Record<string, string> = { title: 'Changed title' };

		for (let index = 0; index < 200; index += 1) {
			await sourceItemService.createKey({ project, data: { keyName: `key${index}`, sourceText: 'Original' }, actor });

			entries[`key${index}`] = 'Changed';
		}

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('en.json', entries));
		await page.getByRole('button', { name: 'Preview changes' }).click();

		const first = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'title', exact: true }) });

		await first.getByRole('button', { name: 'Skip', exact: true }).click();
		await page.getByRole('button', { name: 'Next page' }).click();

		await page.assertVisible(page.getByRole('cell', { name: 'key199', exact: true }));

		await page.getByRole('button', { name: 'Skip', exact: true }).click();
		await page.getByRole('button', { name: 'Previous page' }).click();

		assert.equal(await first.getByRole('button', { name: 'Skip', exact: true }).getAttribute('aria-pressed'), 'true');

		await page.getByRole('button', { name: 'Next page' }).click();

		assert.equal(await page.getByRole('button', { name: 'Skip', exact: true }).getAttribute('aria-pressed'), 'true');
	});

	test('falls back to complete before and after text for expensive diffs', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, user, key, actor } = await setupImport();
		const before = Array.from({ length: 6000 }, (_, index) => `old${index}`).join(' ');
		const after = Array.from({ length: 6000 }, (_, index) => `new${index}`).join(' ');

		await translationService.update({ project, sourceItem: key, languageCode: 'fr', text: before, actor });

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.import.create', { projectId: project.id }));

		await page.waitForFunction("document.activeElement?.id === 'import-step-heading'");
		await page.getByLabel('Files', { exact: true }).setInputFiles(jsonFile('fr.json', { title: after }));
		await page.getByRole('button', { name: 'Preview changes' }).click();
		await page.getByText('Updated (1)', { exact: true }).click();

		await page.assertVisible(page.locator('del'));
		assert.equal(await page.locator('del').count(), 1);
		await page.assertTextContains(page.locator('del'), before);
		await page.assertTextContains(page.locator('ins'), after);
	});
});
