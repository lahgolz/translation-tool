import app from '@adonisjs/core/services/app';
import { Acl } from '@holoyan/adonisjs-permissions';
import { ApiRequest } from '@japa/api-client';
import { test } from '@japa/runner';
import { strFromU8, unzipSync } from 'fflate';
import { mock } from 'node:test';
import { parse, parseDocument } from 'yaml';

import DomainEvent from '#common/models/domain_event';
import { DomainEventService } from '#common/services/domain_event_service';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Membership from '#memberships/models/membership';
import { createUserWithGrants } from '#test-helpers/grants';
import { createFRTranslation } from '#test-helpers/translations';

import { namespaceFolder } from '../../lib/translation_file_format.ts';
import KeyMetadata from '../../models/key_metadata.ts';
import Translation from '../../models/translation.ts';
import { ExportService } from '../../services/export_service.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const sourceItemService = await app.container.make(SourceItemService);
const exportService = await app.container.make(ExportService);
const selection = {
	languages: ['fr'],
	states: ['reviewed', 'approved'],
	namespaces: [null],
	format: 'flat-json',
} as const;

async function setupExport() {
	const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

	await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
	await project.load('languages');

	const actor = await UserFactory.create();
	const user = await createUserWithGrants(['project.view', 'translation.export'], project);

	return { project, actor, user };
}

async function setupNamespacedExport() {
	const { project, actor, user } = await setupExport();
	const key = await sourceItemService.createKey({
		project,
		data: { keyName: 'title', namespace: 'auth', sourceText: 'Source' },
		actor,
	});

	await createFRTranslation(key, { state: 'reviewed' });

	return { project, user };
}

test.group('Translation export', (group) => {
	group.setup(() => {
		ApiRequest.addParser('application/zip', (response, callback) => {
			const chunks: Buffer[] = [];

			response.on('data', (chunk: Buffer) => {
				chunks.push(chunk);
			});
			response.on('end', () => callback(null, Buffer.concat(chunks)));
			response.on('error', (error: Error) => callback(error, null));
		});
	});

	group.teardown(() => ApiRequest.removeParser('application/zip'));

	test('uses the browser language for the ZIP filename, falling back to English', async ({ client }) => {
		const { project, actor, user } = await setupExport();

		await project.merge({ name: 'Äpfel' }).save();

		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', namespace: 'auth', sourceText: 'Source' },
			actor,
		});

		await createFRTranslation(key, { state: 'approved' });

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.json({ ...selection, namespaces: ['auth'] });

		response.assertStatus(200);
		response.assertHeader('content-disposition', 'attachment; filename="apfel.zip"');
	});

	for (const format of ['flat-json', 'structured-json', 'flat-yaml', 'structured-yaml'] as const) {
		test(`round-trips ${format} with exact text and special keys`, async ({ client, assert }) => {
			const { project, actor, user } = await setupExport();

			const entries = [
				['auth.title', '  Bonjour\n世界\n'],
				['__proto__', 'yes'],
				['constructor', '123'],
				['empty', ''],
				['null', 'null'],
				['boolean', 'true'],
			];

			for (const [keyName, text] of entries) {
				const key = await sourceItemService.createKey({ project, data: { keyName, sourceText: 'Source' }, actor });

				await createFRTranslation(key, { text, state: text ? 'approved' : 'untranslated' });
			}

			const response = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.header('Accept', 'application/json')
				.json({ ...selection, format, states: ['approved', 'untranslated'] });

			response.assertStatus(200);
			response.assertHeader('content-type', `application/${format.endsWith('json') ? 'json' : 'yaml'}; charset=utf-8`);
			response.assertHeader(
				'content-disposition',
				`attachment; filename="fr.${format.endsWith('json') ? 'json' : 'yaml'}"`,
			);
			response.assertHeader('cache-control', 'no-store');

			const event = await DomainEvent.query()
				.where('eventType', 'export.generated')
				.where('projectId', project.id)
				.firstOrFail();

			assert.equal(event.actorId, user.id);
			assert.equal(event.entityType, 'project');
			assert.equal(event.entityId, project.id);
			assert.deepEqual(event.metadata, {
				languages: ['fr'],
				namespaces: [''],
				states: ['approved', 'untranslated'],
				format,
				fileCount: 1,
			});

			const data = format.endsWith('json')
				? response.body()
				: parse(Buffer.isBuffer(response.body()) ? response.body().toString() : response.text());

			assert.equal(format.startsWith('structured') ? data.auth.title : data['auth.title'], entries[0][1]);

			for (const [name, text] of entries.slice(1)) {
				assert.equal(data[name], text);
			}

			assert.isTrue(Object.hasOwn(data, '__proto__'));

			const key = await sourceItemService.createKey({
				project,
				data: { keyName: '__proto__.child', namespace: 'safe', sourceText: 'Safe' },
				actor,
			});

			await createFRTranslation(key, { state: 'approved', text: 'safe' });

			const archive = await exportService.download(
				project,
				{
					languages: ['fr'],
					states: ['approved'],
					namespaces: ['safe'],
					format,
				},
				actor,
			);
			const files = unzipSync(archive.body);

			assert.equal(archive.contentType, 'application/zip');
			assert.deepEqual(Object.keys(files), [`safe/fr.${format.endsWith('json') ? 'json' : 'yaml'}`]);

			const text = strFromU8(Object.values(files)[0]);
			const nested = format.endsWith('json') ? JSON.parse(text) : parse(text);

			assert.equal(
				format.startsWith('structured')
					? Object.getOwnPropertyDescriptor(nested, '__proto__')?.value.child
					: nested['__proto__.child'],
				'safe',
			);
		});
	}

	test('packages language and namespace files with exact filters, counts, and safe paths', async ({
		client,
		assert,
	}) => {
		const { project, actor, user } = await setupExport();

		await project.merge({ name: 'Mon Projet — Été 2025' }).save();

		for (const namespace of ['', 'auth', '../billing/é']) {
			const key = await sourceItemService.createKey({
				project,
				data: { keyName: 'title', namespace, sourceText: 'Source' },
				actor,
			});

			await Translation.query().where('sourceItemId', key.id).where('languageCode', 'en').update({ state: 'reviewed' });
			await createFRTranslation(key, { text: `Texte ${namespace}`, state: 'approved' });
		}

		const outdated = await sourceItemService.createKey({
			project,
			data: { keyName: 'outdated', sourceText: 'Outdated' },
			actor,
		});

		await createFRTranslation(outdated, { state: 'outdated' });
		await sourceItemService.createKey({ project, data: { keyName: 'missing', sourceText: 'Missing' }, actor });

		const excluded = await sourceItemService.createKey({
			project,
			data: { keyName: 'excluded', namespace: 'skip', sourceText: 'Skip' },
			actor,
		});

		await createFRTranslation(excluded, { state: 'approved' });

		for (const lifecycleState of ['archived', 'trashed', 'deleted', 'draft', 'deprecated'] as const) {
			const inactive = await sourceItemService.createKey({
				project,
				data: { keyName: lifecycleState, sourceText: 'Inactive' },
				actor,
			});

			await createFRTranslation(inactive, { state: 'approved' });

			inactive.lifecycleState = lifecycleState;

			await inactive.save();
		}

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.json({ ...selection, languages: ['fr', 'en', 'fr'], namespaces: ['auth', null, '../billing/é', 'auth'] });

		response.assertStatus(200);
		response.assertHeader('content-type', 'application/zip');
		response.assertHeader('content-disposition', 'attachment; filename="mon-projet-ete-2025.zip"');

		const files = unzipSync(response.body());

		assert.deepEqual(Object.keys(files), [
			'en.json',
			'fr.json',
			'%2E%2E%2Fbilling%2F%C3%A9/en.json',
			'%2E%2E%2Fbilling%2F%C3%A9/fr.json',
			'auth/en.json',
			'auth/fr.json',
		]);

		assert.deepEqual(JSON.parse(strFromU8(files['auth/fr.json'])), { title: 'Texte auth' });
		assert.deepEqual(JSON.parse(strFromU8(files['en.json'])), { title: 'Source' });
		assert.lengthOf(await KeyMetadata.query().where('projectId', project.id).whereNotNull('lastExportedAt'), 0);

		const events = await DomainEvent.query().where('eventType', 'export.generated').where('projectId', project.id);

		assert.lengthOf(events, 1);
		assert.equal(events[0].actorId, user.id);
		assert.deepEqual(events[0].metadata, {
			languages: ['en', 'fr'],
			namespaces: ['', '../billing/é', 'auth'],
			states: ['approved', 'reviewed'],
			format: 'flat-json',
			fileCount: 6,
		});
	});

	test('keeps a single namespaced file in its ZIP folder', async ({ client, assert }) => {
		const { project, user } = await setupNamespacedExport();

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.json({ ...selection, namespaces: ['auth'] });

		response.assertStatus(200);
		response.assertHeader('content-type', 'application/zip');

		const files = unzipSync(response.body());

		assert.deepEqual(Object.keys(files), ['auth/fr.json']);
	});

	test('omits ZIP files for selected languages without matching translations', async ({ client, assert }) => {
		const { project, user } = await setupNamespacedExport();

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.json({ ...selection, languages: ['en', 'fr'], namespaces: ['auth'] });

		response.assertStatus(200);

		const files = unzipSync(response.body());

		assert.deepEqual(Object.keys(files), ['auth/fr.json']);
	});

	test('uses the project ID for the ZIP filename when the slug is empty', async ({ client }) => {
		const { project, user } = await setupNamespacedExport();

		await project.merge({ name: '日本語' }).save();

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.json({ ...selection, namespaces: ['auth'] });

		response.assertStatus(200);
		response.assertHeader('content-disposition', `attachment; filename="project-${project.id}.zip"`);
	});

	test('truncates the ZIP filename to 255 characters including the extension', async ({ client }) => {
		const { project, user } = await setupNamespacedExport();

		await project.merge({ name: '%'.repeat(120) }).save();

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.json({ ...selection, namespaces: ['auth'] });

		response.assertStatus(200);

		const prefix = 'percent'.repeat(120).slice(0, 251);

		response.assertHeader('content-disposition', `attachment; filename="${prefix}.zip"`);
	});

	test('returns an actionable error when nothing matches', async ({ client, assert }) => {
		const { project, actor, user } = await setupExport();

		await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Source' }, actor });

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.header('Accept', 'application/json')
			.json(selection);

		response.assertStatus(422);
		response.assertBodyContains({ errors: [{ field: 'states', message: 'No translations match your selection.' }] });
		response.assertHeaderMissing('content-disposition');
		assert.isEmpty(await DomainEvent.query().where('eventType', 'export.generated'));
	});

	test('rolls back export recording when an audit write fails', async ({ client, assert, cleanup }) => {
		const { project, actor, user } = await setupExport();
		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor,
		});

		await createFRTranslation(key, { state: 'approved' });

		// oxlint-disable-next-line unbound-method
		const record = DomainEventService.prototype.record;
		const failEvent = mock.method(
			DomainEventService.prototype,
			'record',
			async function (this: DomainEventService, ...[event, transaction]: Parameters<DomainEventService['record']>) {
				await record.call(this, event, transaction);

				throw new Error('Audit recording failed');
			},
		);

		cleanup(() => failEvent.mock.restore());

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.header('Accept', 'application/json')
			.json(selection);

		response.assertStatus(500);
		response.assertHeaderMissing('content-disposition');
		assert.isEmpty(await DomainEvent.query().where('eventType', 'export.generated'));
	});

	for (const state of ['untranslated', 'translated', 'reviewed', 'approved', 'outdated'] as const) {
		test(`selects exactly the ${state} state, including source text`, async ({ client }) => {
			const { project, actor, user } = await setupExport();
			const key = await sourceItemService.createKey({
				project,
				data: { keyName: 'title', sourceText: 'Source' },
				actor,
			});

			await Translation.query().where('sourceItemId', key.id).where('languageCode', 'en').update({ state });
			await createFRTranslation(key, { text: state === 'untranslated' ? '' : 'Target', state });

			const response = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.json({ ...selection, states: [state], languages: ['en'] });

			response.assertStatus(200);
			response.assertBody({ title: 'Source' });

			const target = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.json({ ...selection, states: [state] });

			target.assertStatus(200);
			target.assertBody({ title: state === 'untranslated' ? '' : 'Target' });
		});
	}

	for (const keyName of ['auth..title', '.auth', 'auth.']) {
		test(`rejects structured path ${keyName} while allowing flat output`, async ({ client }) => {
			const { project, actor, user } = await setupExport();

			for (const name of ['auth.title', keyName]) {
				const key = await sourceItemService.createKey({
					project,
					data: { keyName: name, sourceText: 'Source' },
					actor,
				});

				await createFRTranslation(key, { state: 'reviewed' });
			}

			const response = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.header('Accept', 'application/json')
				.json({ ...selection, format: 'structured-json' });

			response.assertStatus(422);
			response.assertTextIncludes('Use flat output.');
			response.assertTextIncludes('language fr');
			response.assertTextIncludes(keyName);
			response.assertHeaderMissing('content-disposition');

			const flat = await client.post(`/projects/${project.id}/export`).loginAs(user).withCsrfToken().json(selection);

			flat.assertStatus(200);
		});
	}

	test('returns the validation error when a later archive document is invalid', async ({ client, assert }) => {
		const { project, actor, user } = await setupExport();
		const first = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor,
		});
		const invalid = await sourceItemService.createKey({
			project,
			data: { namespace: 'z-invalid', keyName: 'auth..title', sourceText: 'Invalid' },
			actor,
		});

		await createFRTranslation(first, { state: 'approved' });
		await createFRTranslation(invalid, { state: 'approved' });

		const response = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(user)
			.withCsrfToken()
			.header('Accept', 'application/json')
			.json({ ...selection, namespaces: [null, 'z-invalid'], format: 'structured-json' });

		response.assertStatus(422);
		response.assertTextIncludes('auth..title');
		response.assertHeaderMissing('content-disposition');
		assert.isEmpty(await DomainEvent.query().where('eventType', 'export.generated'));
	});

	test('keeps conflicting key paths flat and structures unrelated keys', async ({ client, assert }) => {
		const { project, actor, user } = await setupExport();

		const expected = {
			auth: 'auth',
			'auth.test': 'auth.test',
			test: { '10': 'test.10', '2': 'test.2', test1: 'test.test1', test2: 'test.test2' },
		};

		for (const keyName of ['auth', 'auth.test', 'test.test2', 'test.test1', 'test.2', 'test.10']) {
			const key = await sourceItemService.createKey({ project, data: { keyName, sourceText: 'Source' }, actor });

			await createFRTranslation(key, { text: keyName, state: 'approved' });
		}

		for (const format of ['structured-json', 'structured-yaml'] as const) {
			const response = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.header('Accept', 'application/json')
				.json({ ...selection, format });

			response.assertStatus(200);

			const data = format.endsWith('json') ? response.body() : parse(response.text());

			assert.deepEqual(data, expected);

			const ordered = parseDocument(response.text()).toJS({ mapAsMap: true }) as Map<string, Map<string, string>>;

			assert.deepEqual(ordered.get('test')?.keys().toArray(), ['10', '2', 'test1', 'test2']);
		}
	});

	for (const invalid of [
		{ languages: [] },
		{ states: [] },
		{ namespaces: [] },
		{ languages: ['de'] },
		{ namespaces: ['other-project'] },
		{ states: ['pending'] },
		{ format: 'xml' },
	]) {
		test(`validates selection ${JSON.stringify(invalid)}`, async ({ client }) => {
			const { project, actor, user } = await setupExport();

			await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Source' }, actor });

			const response = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.header('Accept', 'application/json')
				.json({ ...selection, ...invalid });

			response.assertStatus(422);
			response.assertHeaderMissing('content-disposition');
		});
	}

	test('requires authentication, CSRF, and both permissions in the requested project', async ({ client }) => {
		const { project, actor } = await setupExport();

		await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Source' }, actor });

		const guest = await client.get(`/projects/${project.id}/export`).redirects(0);

		guest.assertHeader('location', '/login');

		for (const grants of [[], ['project.view'], ['translation.export']]) {
			const user = grants.length === 0 ? await UserFactory.create() : await createUserWithGrants(grants, project);

			const page = await client.get(`/projects/${project.id}/export`).loginAs(user);

			page.assertStatus(403);

			const download = await client
				.post(`/projects/${project.id}/export`)
				.loginAs(user)
				.withCsrfToken()
				.json(selection);

			download.assertStatus(403);
		}

		const other = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'translation.export'], other);

		const forbidden = await client.post(`/projects/${project.id}/export`).loginAs(user).withCsrfToken().json(selection);

		forbidden.assertStatus(403);

		const authorized = await createUserWithGrants(['project.view', 'translation.export'], project);

		const csrf = await client
			.post(`/projects/${project.id}/export`)
			.loginAs(authorized)
			.redirects(0)
			.header('Accept', 'application/json')
			.json(selection);

		csrf.assertStatus(302);
		csrf.assertFlashMessage('error', 'Invalid or expired CSRF token');
		csrf.assertHeaderMissing('content-disposition');
	});

	test('shows active namespace choices and defaults to the displayed languages', async ({ client }) => {
		const { project, actor, user } = await setupExport();

		await sourceItemService.createKey({
			project,
			data: { keyName: 'title', namespace: 'billing/invoices', sourceText: 'Source' },
			actor,
		});

		const archived = await sourceItemService.createKey({
			project,
			data: { keyName: 'old', namespace: 'old', sourceText: 'Old' },
			actor,
		});

		archived.lifecycleState = 'archived';

		await archived.save();

		const page = await client.get(`/projects/${project.id}/export`).qs({ languages: 'fr' }).loginAs(user).withInertia();

		page.assertStatus(200);
		page.assertTextIncludes('billing%2Finvoices');
		page.assertTextIncludes('projects/export');

		const index = await client.get(`/projects/${project.id}`).loginAs(user).withInertia();

		index.assertInertiaPropsContains({ canExport: true });
	});

	test('updates import choices and export eligibility when the last active key is archived and restored', async ({
		client,
		assert,
	}) => {
		const { project, actor } = await setupExport();
		const user = await createUserWithGrants(['project.view', 'translation.import', 'translation.export'], project);
		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', namespace: 'billing/invoices', sourceText: 'Title' },
			actor,
		});

		await createFRTranslation(key, { state: 'approved' });

		const url = `/projects/${project.id}`;
		const choices = [{ value: 'billing/invoices', folder: 'billing%2Finvoices' }];

		async function checkChoices(isAvailable: boolean) {
			const exportPage = await client.get(`${url}/export`).loginAs(user).withInertia();

			exportPage.assertStatus(200);
			assert.equal(exportPage.text().includes('billing%2Finvoices'), isAvailable);

			const importPage = await client.get(`${url}/import`).loginAs(user).withInertia();

			importPage.assertStatus(200);
			assert.deepEqual(importPage.inertiaProps.namespaces, isAvailable ? choices : []);

			const file = await client
				.post(`${url}/export`)
				.loginAs(user)
				.withCsrfToken()
				.header('Accept', 'application/json')
				.json({ ...selection, namespaces: ['billing/invoices'] });

			file.assertStatus(isAvailable ? 200 : 422);

			if (!isAvailable) {
				file.assertHeaderMissing('content-disposition');
			}
		}

		await checkChoices(true);

		const archived = await sourceItemService.archiveKey({ sourceItem: key, reason: 'Archived for testing', actor });

		await checkChoices(false);
		await sourceItemService.restore({
			sourceItem: archived,
			actor,
			permissions: { canArchive: true, canTrash: false },
		});
		await checkChoices(true);
	});

	test('export grants are independent of language edit assignments, with admin bypass', async ({ client }) => {
		const { project, actor } = await setupExport();
		const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Source' }, actor });

		await createFRTranslation(key, { state: 'approved' });

		const role = await Acl.role().create({ slug: 'translator', title: 'Translator' });

		await Acl.role(role).sync(['project.view', 'translation.export']);

		const user = await UserFactory.create();
		const membership = await Membership.create({ userId: user.id, projectId: project.id, roleId: Number(role.id) });

		await membership.related('languages').create({ languageCode: 'en' });

		const response = await client.post(`/projects/${project.id}/export`).loginAs(user).withCsrfToken().json(selection);

		response.assertStatus(200);

		await Acl.role().create({ slug: 'admin', title: 'Admin' });
		await Acl.model(actor).assignRole('admin');

		const admin = await client.post(`/projects/${project.id}/export`).loginAs(actor).withCsrfToken().json(selection);

		admin.assertStatus(200);
	});

	test('folder encoding is safe and distinct', ({ assert }) => {
		assert.equal(namespaceFolder('billing/invoices'), 'billing%2Finvoices');
		assert.equal(namespaceFolder('../é\\'), '%2E%2E%2F%C3%A9%5C');
		assert.equal(namespaceFolder('%2F'), '%252F');
		assert.equal(namespaceFolder('auth-v2_3'), 'auth-v2_3');
		assert.equal(namespaceFolder(''), '');
	});

	test('exports only the current project when other projects have matching keys', async ({ assert }) => {
		const { project, actor } = await setupExport();
		const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Source' }, actor });

		await createFRTranslation(key, { state: 'reviewed', text: 'Current' });

		const other = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await other.related('languages').create({ languageCode: 'en' });

		const otherKey = await sourceItemService.createKey({
			project: other,
			data: { keyName: 'title', sourceText: 'Other' },
			actor,
		});

		await createFRTranslation(otherKey, { state: 'reviewed', text: 'Other' });

		const download = await exportService.download(
			project,
			{
				languages: ['fr'],
				states: ['reviewed'],
				namespaces: [null],
				format: 'flat-json',
			},
			actor,
		);

		assert.deepEqual(JSON.parse(download.body.toString()), { title: 'Current' });
	});
});
