// oxlint-disable unbound-method

import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';
import { strFromU8, unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createUserWithGrants } from '#test-helpers/grants';
import { createFRTranslation } from '#test-helpers/translations';

import Translation from '../../models/translation.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const sourceItemService = await app.container.make(SourceItemService);

async function setupExport() {
	const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

	await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

	const actor = await UserFactory.create();
	const user = await createUserWithGrants(['project.view', 'translation.export'], project);

	return { project, actor, user };
}

test.group('Translation export (browser)', () => {
	test('opens with defaults through Inertia and downloads namespace files in all four formats', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, actor, user } = await setupExport();

		await project.merge({ name: 'Marketing Site' }).save();

		for (const namespace of ['', 'billing/invoices']) {
			const key = await sourceItemService.createKey({
				project,
				data: { keyName: 'auth.title', namespace, sourceText: 'Sign in' },
				actor,
			});

			await createFRTranslation(key, { state: 'reviewed' });
			await Translation.query().where('sourceItemId', key.id).where('languageCode', 'en').update({ state: 'approved' });
		}

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.show', { projectId: project.id }));

		await page.evaluate("document.documentElement.dataset.exportNavigation = 'preserved'");
		await page.getByRole('button', { name: 'Export', exact: true }).click();

		await page.assertVisible(page.getByRole('heading', { name: 'Export translations' }));
		assert.equal(await page.evaluate('document.documentElement.dataset.exportNavigation'), 'preserved');
		assert.equal(await page.getByRole('option').count(), 0);
		assert.equal(await page.getByText('Structured output expands dotted keys.', { exact: false }).count(), 0);
		assert.equal(await page.getByText('Files with matching entries will be included.', { exact: false }).count(), 0);

		const languages = page.getByRole('combobox', { name: 'Languages', exact: true });

		await languages.click();

		assert.equal(
			await page.getByRole('option', { name: 'French | Français (fr)', exact: true }).getAttribute('aria-selected'),
			'true',
		);
		assert.equal(
			await page.getByRole('option', { name: 'English | English (en)', exact: true }).getAttribute('aria-selected'),
			'true',
		);

		await languages.fill('French');

		assert.equal(await page.getByRole('option').count(), 1);

		await languages.fill('');
		await page.getByRole('option', { name: 'English | English (en)', exact: true }).click();
		await languages.press('Escape');

		const states = page.getByRole('combobox', { name: 'Review states', exact: true });

		await states.click();

		for (const state of ['Reviewed', 'Approved']) {
			assert.equal(await page.getByRole('option', { name: state, exact: true }).getAttribute('aria-selected'), 'true');
		}

		for (const state of ['Untranslated', 'Translated', 'Outdated']) {
			assert.equal(await page.getByRole('option', { name: state, exact: true }).getAttribute('aria-selected'), 'false');
		}

		await states.press('Escape');

		const namespaces = page.getByRole('combobox', { name: 'Namespaces', exact: true });

		await namespaces.click();

		assert.equal(
			await page.getByRole('option', { name: 'No namespace', exact: true }).getAttribute('aria-selected'),
			'true',
		);
		assert.equal(
			await page.getByRole('option', { name: 'billing/invoices', exact: true }).getAttribute('aria-selected'),
			'true',
		);

		await namespaces.press('Escape');

		for (const format of ['Flat JSON', 'Structured JSON', 'Flat YAML', 'Structured YAML']) {
			await page.getByLabel('Format', { exact: true }).click();
			await page.getByRole('option', { name: format, exact: true }).click();

			const pending = page.waitForEvent('download');

			await page.getByRole('button', { name: 'Download export', exact: true }).click();

			const download = await pending;

			assert.equal(download.suggestedFilename(), 'marketing-site.zip');

			const files = unzipSync(await readFile(await download.path()));
			const extension = format.endsWith('JSON') ? 'json' : 'yaml';

			assert.deepEqual(Object.keys(files), [`fr.${extension}`, `billing%2Finvoices/fr.${extension}`]);

			for (const bytes of Object.values(files)) {
				const text = strFromU8(bytes);
				const data = extension === 'json' ? JSON.parse(text) : parse(text);

				assert.equal(format.startsWith('Structured') ? data.auth.title : data['auth.title'], 'Se connecter');
			}
		}

		await languages.click();
		await page.getByRole('checkbox', { name: 'Select all languages', exact: true }).check();
		await languages.press('Escape');

		const pending = page.waitForEvent('download');

		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		const download = await pending;
		const files = unzipSync(await readFile(await download.path()));

		assert.deepEqual(Object.keys(files), [
			'en.yaml',
			'fr.yaml',
			'billing%2Finvoices/en.yaml',
			'billing%2Finvoices/fr.yaml',
		]);
	});

	test('keeps selections through validation and network failures and downloads a single root file', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, actor, user } = await setupExport();
		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Sign in' },
			actor,
		});

		await createFRTranslation(key, { state: 'translated', text: 'Connexion' });
		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.show', { projectId: project.id }));

		await page.getByRole('button', { name: 'Export', exact: true }).click();
		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		await page.assertTextContains('[data-slot="dialog-content"]', 'No translations match your selection.');

		const languages = page.getByRole('combobox', { name: 'Languages', exact: true });

		await languages.click();

		assert.equal(
			await page.getByRole('option', { name: 'French | Français (fr)', exact: true }).getAttribute('aria-selected'),
			'true',
		);

		await languages.press('Escape');

		const states = page.getByRole('combobox', { name: 'Review states', exact: true });

		await states.click();
		await page.getByRole('option', { name: 'Translated', exact: true }).click();
		await states.press('Escape');
		await languages.click();
		await page.getByRole('option', { name: 'English | English (en)', exact: true }).click();
		await languages.press('Escape');

		const namespaces = page.getByRole('combobox', { name: 'Namespaces', exact: true });

		await namespaces.click();
		await page.getByRole('checkbox', { name: 'Select all namespaces', exact: true }).uncheck();
		await namespaces.press('Escape');
		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		await page.assertVisible(page.getByRole('alert'));

		await namespaces.click();
		await page.getByRole('checkbox', { name: 'Select all namespaces', exact: true }).check();
		await namespaces.press('Escape');
		await page.route(`**/projects/${project.id}/export`, async (request) => request.abort(), { times: 1 });
		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		await page.assertVisible(page.getByRole('alert'));

		await page.route(
			`**/projects/${project.id}/export`,
			async (request) =>
				request.fulfill({
					contentType: 'text/html',
					body: '<p>Sign in</p>',
					headers: { 'Content-Disposition': 'attachment; filename="fr.json"' },
				}),
			{ times: 1 },
		);
		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		await page.assertVisible(page.getByText('Your session may have expired.', { exact: false }));

		await page.route(
			`**/projects/${project.id}/export`,
			async (request) =>
				request.fulfill({
					contentType: 'application/yaml',
					body: 'title: Connexion',
					headers: { 'Content-Disposition': 'attachment; filename="fr.yaml"' },
				}),
			{ times: 1 },
		);
		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		await page.assertVisible(page.getByText('Your session may have expired.', { exact: false }));

		const pending = page.waitForEvent('download');

		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		const download = await pending;

		assert.equal(download.suggestedFilename(), 'fr.json');

		const text = await readFile(await download.path(), 'utf8');

		assert.deepEqual(JSON.parse(text), { title: 'Connexion' });
	});

	test('keeps conflicting keys flat and structures unrelated keys', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const { project, actor, user } = await setupExport();

		for (const keyName of ['auth', 'auth.test', 'test.test1', 'test.test2']) {
			const key = await sourceItemService.createKey({ project, data: { keyName, sourceText: 'Source' }, actor });

			await createFRTranslation(key, { state: 'approved', text: keyName });
		}

		await visit(route('home'));
		await browserContext.loginAs(user);

		const page = await visit(route('projects.show', { projectId: project.id }));

		await page.getByRole('button', { name: 'Export', exact: true }).click();

		await page.getByLabel('Format', { exact: true }).click();
		await page.getByRole('option', { name: 'Structured JSON', exact: true }).click();

		const pending = page.waitForEvent('download');

		await page.getByRole('button', { name: 'Download export', exact: true }).click();

		const download = await pending;

		assert.equal(download.suggestedFilename(), 'fr.json');

		const text = await readFile(await download.path(), 'utf8');

		assert.deepEqual(JSON.parse(text), {
			auth: 'auth',
			'auth.test': 'auth.test',
			test: { test1: 'test.test1', test2: 'test.test2' },
		});
	});
});
