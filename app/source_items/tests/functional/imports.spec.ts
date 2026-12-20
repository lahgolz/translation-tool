import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import type { ApiRequest } from '@japa/api-client';
import { test } from '@japa/runner';
import { unzipSync } from 'fflate';

import DomainEvent from '#common/models/domain_event';
import { DomainEventService } from '#common/services/domain_event_service';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Membership from '#memberships/models/membership';
import { PermissionResolver } from '#memberships/services/permission_resolver';
import type Project from '#projects/models/project';
import { createUserWithGrants } from '#test-helpers/grants';
import type User from '#users/models/user';

import { IMPORT_LIMITS } from '../../lib/import_files.ts';
import type { ImportPreview } from '../../lib/types.ts';
import { compareText } from '../../lib/utils.ts';
import KeyMetadata from '../../models/key_metadata.ts';
import SourceItem from '../../models/source_item.ts';
import Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { ExportService } from '../../services/export_service.ts';
import {
	ImportService,
	importEntryId,
	type ImportRequest,
	ImportStaleError,
	ImportTokenError,
} from '../../services/import_service.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationChanges } from '../../services/translation_changes.ts';
import { TranslationService } from '../../services/translation_service.ts';

const sourceItemService = await app.container.make(SourceItemService);
const translationService = await app.container.make(TranslationService);
const importService = await app.container.make(ImportService);
const exportService = await app.container.make(ExportService);

type Files = Record<string, string | Record<string, unknown> | Uint8Array>;

function uploads(files: Files) {
	return Object.entries(files).map(([name, content]) => ({
		name,
		bytes:
			content instanceof Uint8Array
				? content
				: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)),
	}));
}

function confirmed(preview: ImportPreview) {
	return preview.files.map((file) => ({ file: file.path, language: file.language, namespace: file.namespace }));
}

async function previewFor({
	project,
	user,
	files,
	options = {},
}: {
	project: Project;
	user: User;
	files: Files;
	options?: Partial<Omit<ImportRequest, 'uploads'>>;
}) {
	const base = { uploads: uploads(files), mode: options.mode ?? 'upsert' } as const;
	const detected = await importService.preview(project, user, base);
	const request: ImportRequest = {
		...base,
		mappings: options.mappings ?? confirmed(detected),
		decisions: options.decisions,
	};

	if (request.decisions?.length) {
		const reviewed = await importService.preview(project, user, { ...request, decisions: [] });

		request.reviewToken = reviewed.reviewToken ?? undefined;
	}

	return { request, preview: await importService.preview(project, user, request) };
}

async function importFiles({
	project,
	user,
	files,
	options = {},
}: {
	project: Project;
	user: User;
	files: Files;
	options?: Partial<Omit<ImportRequest, 'uploads'>>;
}) {
	const { request, preview } = await previewFor({ project, user, files, options });

	if (!preview.token) {
		throw new Error(`Preview cannot be applied: ${JSON.stringify(preview.errors)} ${preview.counts.conflicts}`);
	}

	return importService.apply({ project, actor: user, request, token: preview.token });
}

async function setupImport() {
	const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

	await project
		.related('languages')
		.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);
	await project.load('languages');

	const actor = await UserFactory.create();
	const user = await createUserWithGrants(['project.view', 'translation.import'], project);

	return { project, actor, user };
}

async function translationOf(project: Project, keyName: string, languageCode: string) {
	const metadata = await KeyMetadata.query()
		.where('projectId', project.id)
		.where('namespace', '')
		.where('keyName', keyName)
		.firstOrFail();

	return Translation.query().where('sourceItemId', metadata.sourceItemId).where('languageCode', languageCode).first();
}

async function versionsOf(translation: Translation | null) {
	return TranslationVersion.query()
		.where('translationId', translation?.id ?? 0)
		.orderBy('versionNumber');
}

async function contentCounts() {
	const [items, translations, versions, events] = await Promise.all([
		SourceItem.query().count('* as total'),
		Translation.query().count('* as total'),
		TranslationVersion.query().count('* as total'),
		DomainEvent.query().count('* as total'),
	]);

	return [items, translations, versions, events].map((rows) => Number(rows[0].$extras.total));
}

async function rejection(promise: Promise<unknown>) {
	try {
		await promise;

		return null;
	} catch (error) {
		return error;
	}
}

function compareRows(left: readonly string[], right: readonly string[]) {
	return compareText(JSON.stringify(left), JSON.stringify(right));
}

function multipart({
	request,
	files,
	settings,
	token,
}: {
	request: ApiRequest;
	files: Files;
	settings: unknown;
	token?: string;
}) {
	for (const { name, bytes } of uploads(files)) {
		request.file('files[]', Buffer.from(bytes), { filename: name });
	}

	request.field('settings', JSON.stringify(settings));

	if (token) {
		request.field('token', token);
	}

	return request;
}

test.group('Translation import', () => {
	test('upsert creates keys from source and target files with one attributed import event', async ({ assert }) => {
		const { project, user } = await setupImport();
		const summary = await importFiles({
			project,
			user,
			files: {
				'fr.json': { auth: { title: 'Se connecter' }, 'only.target': 'Cible' },
				'en.json': { auth: { title: 'Sign in' }, 'auth.cta': '  Go\n' },
			},
		});

		assert.deepInclude(summary.counts, { keysCreated: 3, valuesCreated: 4, valuesUpdated: 0, conflicts: 0 });

		const source = await translationOf(project, 'auth.title', 'en');
		const sourceVersions = await versionsOf(source);

		assert.equal(source?.text, 'Sign in');
		assert.equal(source?.state, 'translated');
		assert.lengthOf(sourceVersions, 1);
		assert.equal(sourceVersions[0].changeSource, 'import');
		assert.equal(sourceVersions[0].importEventId, summary.importEventId);

		const importedSource = await translationOf(project, 'auth.cta', 'en');

		assert.equal(importedSource?.text, '  Go\n');

		const targetOnlySource = await translationOf(project, 'only.target', 'en');

		assert.equal(targetOnlySource?.text, '');
		assert.equal(targetOnlySource?.state, 'untranslated');

		const target = await translationOf(project, 'only.target', 'fr');

		assert.equal(target?.state, 'translated');

		const event = await DomainEvent.findOrFail(summary.importEventId);

		assert.equal(event.eventType, 'import.completed');
		assert.equal(event.projectId, project.id);
		assert.deepEqual(event.metadata.files, ['fr.json', 'en.json']);
		assert.equal(event.metadata.mode, 'upsert');
		assert.deepEqual(event.metadata.counts, summary.counts);

		const linked = await TranslationVersion.query().where('importEventId', summary.importEventId);

		assert.lengthOf(linked, 5);
		assert.lengthOf(
			await DomainEvent.query().where('eventType', 'source_item.created').where('projectId', project.id),
			3,
		);
	});

	test('modes evaluate key existence before processing any file', async ({ assert }) => {
		const { project, actor, user } = await setupImport();

		await sourceItemService.createKey({ project, data: { keyName: 'existing', sourceText: 'Existing' }, actor });

		const files = {
			'en.json': { existing: 'Changed', fresh: 'Fresh' },
			'fr.json': { existing: 'Existant', fresh: 'Frais' },
		};
		const createOnly = await previewFor({ project, user, files, options: { mode: 'create_only' } });
		const outcomes = Object.fromEntries(createOnly.preview.rows.map((row) => [row.id, row.outcome]));

		assert.equal(outcomes[importEntryId('', 'existing', 'en')], 'skip');
		assert.equal(outcomes[importEntryId('', 'existing', 'fr')], 'skip');
		assert.equal(outcomes[importEntryId('', 'fresh', 'en')], 'create');
		assert.equal(outcomes[importEntryId('', 'fresh', 'fr')], 'create');

		const updateExisting = await previewFor({ project, user, files, options: { mode: 'update_existing' } });
		const updates = Object.fromEntries(updateExisting.preview.rows.map((row) => [row.id, row]));

		assert.equal(updates[importEntryId('', 'fresh', 'fr')].outcome, 'skip');
		assert.equal(updates[importEntryId('', 'existing', 'fr')].outcome, 'create');
		assert.equal(updates[importEntryId('', 'existing', 'en')].conflict, 'source_changed');

		await importFiles({ project, user, files, options: { mode: 'create_only' } });

		const existingSource = await translationOf(project, 'existing', 'en');

		assert.equal(existingSource?.text, 'Existing');

		const freshTarget = await translationOf(project, 'fresh', 'fr');

		assert.equal(freshTarget?.text, 'Frais');
		assert.lengthOf(await versionsOf(await translationOf(project, 'fresh', 'en')), 1);
	});

	test('identical text is unchanged and preserves review; changes become translated or untranslated', async ({
		assert,
	}) => {
		const { project, actor, user } = await setupImport();
		const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });
		const other = await sourceItemService.createKey({
			project,
			data: { keyName: 'other', sourceText: 'Other' },
			actor,
		});

		await translationService.update({ project, sourceItem: key, languageCode: 'fr', text: 'Titre', actor });
		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem: key,
			languageCode: 'fr',
			actor,
		});
		await translationService.reviewDecision({
			decision: 'approve',
			project,
			sourceItem: key,
			languageCode: 'fr',
			actor,
		});
		await translationService.update({ project, sourceItem: other, languageCode: 'fr', text: 'Autre', actor });
		await translationService.update({ project, sourceItem: other, languageCode: 'de', text: 'Andere', actor });

		const before = await versionsOf(await translationOf(project, 'title', 'fr'));
		const summary = await importFiles({
			project,
			user,
			files: {
				'en.json': { title: 'Title', other: 'Other' },
				'fr.json': { title: 'Titre', other: 'Autre modifié' },
				'de.json': { other: '' },
			},
		});

		assert.deepInclude(summary.counts, { unchanged: 3, valuesUpdated: 2, conflicts: 0, invalidations: 0 });

		const approved = await translationOf(project, 'title', 'fr');

		assert.equal(approved?.state, 'approved');
		assert.lengthOf(await versionsOf(approved), before.length);

		const otherTarget = await translationOf(project, 'other', 'fr');

		assert.equal(otherTarget?.state, 'translated');

		const emptied = await translationOf(project, 'other', 'de');

		assert.equal(emptied?.text, '');
		assert.equal(emptied?.state, 'untranslated');

		const emptyVersions = await versionsOf(emptied);

		assert.equal(emptyVersions.at(-1)?.changeSource, 'import');
	});

	test('changed source and reviewed targets need per-entry decisions with no overwrite preselected', async ({
		assert,
	}) => {
		const { project, actor, user } = await setupImport();
		const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });

		for (const language of ['fr', 'de']) {
			await translationService.update({
				project,
				sourceItem: key,
				languageCode: language,
				text: `Title ${language}`,
				actor,
			});
			await translationService.reviewDecision({
				decision: 'review',
				project,
				sourceItem: key,
				languageCode: language,
				actor,
			});
		}

		const files = { 'en.json': { title: 'New title' }, 'fr.json': { title: 'Nouveau titre' } };
		const unresolved = await previewFor({ project, user, files });
		const sourceId = importEntryId('', 'title', 'en');
		const frenchId = importEntryId('', 'title', 'fr');

		assert.isNull(unresolved.preview.token);
		assert.equal(unresolved.preview.counts.conflicts, 2);
		assert.isTrue(unresolved.preview.rows.every((row) => row.decision === null && row.outcome === 'conflict'));
		assert.deepEqual(unresolved.preview.rows.find((row) => row.id === sourceId)?.invalidates, [
			{ language: 'de', state: 'reviewed' },
			{ language: 'fr', state: 'reviewed' },
		]);
		assert.equal(unresolved.preview.counts.invalidations, 0);
		assert.lengthOf(unresolved.preview.warnings, 1);

		const blocked = await rejection(
			importService.apply({ project, actor: user, request: unresolved.request, token: unresolved.preview.token ?? '' }),
		);

		assert.instanceOf(blocked, ImportTokenError, 'undecided conflicts cannot issue an apply token');

		const skipped = await rejection(
			importFiles({
				project,
				user,
				files,
				options: {
					decisions: [
						{ entry: sourceId, decision: 'skip' },
						{ entry: frenchId, decision: 'skip' },
					],
				},
			}),
		);

		assert.instanceOf(skipped, Error, 'nothing to apply when every conflict is skipped');

		const skippedAll = await previewFor({
			project,
			user,
			files,
			options: {
				decisions: [
					{ entry: sourceId, decision: 'skip' },
					{ entry: frenchId, decision: 'skip' },
				],
			},
		});

		assert.isNull(skippedAll.preview.token);
		assert.include(skippedAll.preview.warnings.join(' '), 'Nothing to import');

		const resolved = await previewFor({
			project,
			user,
			files,
			options: {
				decisions: [
					{ entry: sourceId, decision: 'overwrite' },
					{ entry: frenchId, decision: 'skip' },
				],
			},
		});

		assert.isString(resolved.preview.token);

		const changedDecisions = {
			...resolved.request,
			decisions: [{ entry: frenchId, decision: 'overwrite' as const }],
		};

		assert.instanceOf(
			await rejection(
				importService.apply({ project, actor: user, request: changedDecisions, token: resolved.preview.token ?? '' }),
			),
			ImportTokenError,
			'changing decisions requires a fresh preview',
		);

		const summary = await importService.apply({
			project,
			actor: user,
			request: { ...resolved.request, decisions: resolved.request.decisions?.toReversed() },
			token: resolved.preview.token ?? '',
		});

		assert.deepInclude(summary.counts, { valuesUpdated: 1, skipped: 1, invalidations: 2 });

		const source = await translationOf(project, 'title', 'en');

		assert.equal(source?.text, 'New title');

		for (const language of ['fr', 'de']) {
			const translation = await translationOf(project, 'title', language);
			const versions = await versionsOf(translation);
			const last = versions.at(-1);

			assert.equal(translation?.state, 'outdated');
			assert.equal(translation?.text, `Title ${language}`);
			assert.equal(last?.changeSource, 'source_change');
			assert.equal(last?.importEventId, summary.importEventId);
		}
	});

	test('plans the invalidation and final state when the source and a reviewed target are both overwritten', async ({
		assert,
	}) => {
		const { project, actor, user } = await setupImport();
		const item = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });

		for (const language of ['fr', 'de']) {
			await translationService.update({
				project,
				sourceItem: item,
				languageCode: language,
				text: `Old ${language}`,
				actor,
			});
			await translationService.reviewDecision({
				decision: 'review',
				project,
				sourceItem: item,
				languageCode: language,
				actor,
			});
		}

		const { request, preview } = await previewFor({
			project,
			user,
			files: {
				'fr.json': { title: '' },
				'en.json': { title: 'New source' },
			},
			options: {
				decisions: ['en', 'fr'].map((language) => ({
					entry: importEntryId('', 'title', language),
					decision: 'overwrite',
				})),
			},
		});

		assert.isString(preview.token);
		assert.deepEqual(preview.rows.find((row) => row.isSource)?.invalidates, [
			{ language: 'de', state: 'reviewed' },
			{ language: 'fr', state: 'reviewed', finalState: 'untranslated' },
		]);

		const summary = await importService.apply({ project, actor: user, request, token: preview.token ?? '' });

		assert.deepEqual(summary.counts, preview.counts);
		assert.equal(summary.counts.invalidations, 2);

		const german = await translationOf(project, 'title', 'de');

		assert.equal(german?.state, 'outdated');

		const french = await translationOf(project, 'title', 'fr');

		assert.equal(french?.state, 'untranslated');

		const versions = await versionsOf(french);

		assert.deepEqual(
			versions
				.filter((version) => version.importEventId === summary.importEventId)
				.map((version) => [version.stateAfter, version.changeSource]),
			[
				['outdated', 'source_change'],
				['untranslated', 'import'],
			],
		);
	});

	test('reopens conflict decisions when a preview is stale', async ({ assert }) => {
		const { project, actor, user } = await setupImport();
		const item = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });
		const french = importEntryId('', 'title', 'fr');
		const source = importEntryId('', 'title', 'en');

		await translationService.update({ project, sourceItem: item, languageCode: 'fr', text: 'Titre', actor });
		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem: item,
			languageCode: 'fr',
			actor,
		});

		const files = { 'en.json': { title: 'New source' }, 'fr.json': { title: 'Replacement' } };
		const { request, preview } = await previewFor({
			project,
			user,
			files,
			options: {
				decisions: [
					{ entry: source, decision: 'skip' },
					{ entry: french, decision: 'overwrite' },
				],
			},
		});

		assert.isString(preview.token);

		await translationService.update({
			project,
			sourceItem: item,
			languageCode: 'fr',
			text: 'New reviewed value',
			actor,
		});
		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem: item,
			languageCode: 'fr',
			actor,
		});

		const error = await rejection(importService.apply({ project, actor: user, request, token: preview.token ?? '' }));

		assert.instanceOf(error, ImportStaleError);

		const refreshed = (error as ImportStaleError).preview;

		assert.isNull(refreshed.token);
		assert.equal(refreshed.counts.conflicts, 2);
		assert.isTrue(refreshed.rows.every((row) => row.decision === null && row.outcome === 'conflict'));
		assert.equal(refreshed.rows.find((row) => row.id === french)?.before, 'New reviewed value');

		const unchanged = await translationOf(project, 'title', 'fr');

		assert.equal(unchanged?.text, 'New reviewed value');
	});

	test('ties refresh decisions to the reviewed key identity and expires review consent', async ({ assert }) => {
		const { project, actor, user } = await setupImport();
		const original = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor,
		});
		const { request, preview } = await previewFor({ project, user, files: { 'en.json': { title: 'Replacement' } } });
		const decisions = [{ entry: importEntryId('', 'title', 'en'), decision: 'overwrite' as const }];

		assert.isNull(preview.token);
		assert.isString(preview.reviewToken);

		const withoutReview = await importService.preview(project, user, { ...request, decisions });

		assert.isTrue(withoutReview.decisionsReset);
		assert.isNull(withoutReview.token);

		const reviewedRequest = { ...request, decisions, reviewToken: preview.reviewToken ?? undefined };
		const unchanged = await importService.preview(project, user, reviewedRequest);

		assert.isFalse(unchanged.decisionsReset);
		assert.isString(unchanged.token);

		await sourceItemService.updateKey({
			project,
			sourceItem: original,
			data: { keyName: 'old-title' },
			actor,
			permissions: { canRename: true, canEditMetadata: false },
		});
		await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });

		const replaced = await importService.preview(project, user, reviewedRequest);

		assert.isTrue(replaced.decisionsReset);
		assert.equal(replaced.rows[0].before, preview.rows[0].before);
		assert.isNull(replaced.rows[0].decision);
		assert.isNull(replaced.token);

		const now = Date.now;
		let expiredReview: ImportPreview;

		try {
			Date.now = () => now() - 16 * 60 * 1000;
			expiredReview = await importService.preview(project, user, request);
		} finally {
			Date.now = now;
		}

		const expired = await importService.preview(project, user, {
			...reviewedRequest,
			reviewToken: expiredReview.reviewToken ?? undefined,
		});

		assert.isTrue(expired.decisionsReset);
		assert.isNull(expired.token);
	});

	test('matches imported translations and their history by key identity across creation batches', async ({
		assert,
	}) => {
		const { project, user } = await setupImport();
		const entries = (prefix: string) =>
			Object.fromEntries(Array.from({ length: 110 }, (_, index) => [`key${index}`, `${prefix} ${index}`]));
		const files = {
			'cart-fr.json': entries('cart fr'),
			'account-en.json': entries('account en'),
			'account-fr.json': entries('account fr'),
			'cart-en.json': entries('cart en'),
		};
		const summary = await importFiles({
			project,
			user,
			files,
			options: {
				mappings: Object.keys(files).map((file) => {
					const [namespace, language] = file.slice(0, -5).split('-', 2);

					return { file, namespace, language };
				}),
			},
		});
		const keys = await KeyMetadata.query().where('projectId', project.id);
		const translations = await Translation.query().whereIn(
			'sourceItemId',
			keys.map((key) => key.sourceItemId),
		);
		const versions = await TranslationVersion.query().where('importEventId', summary.importEventId);
		const byItem = Map.groupBy(translations, (translation) => translation.sourceItemId);
		const history = new Map(versions.map((version) => [version.translationId, version]));

		assert.lengthOf(keys, 220);
		assert.lengthOf(versions, 440);

		for (const key of keys) {
			const values = byItem.get(key.sourceItemId) ?? [];

			assert.lengthOf(values, 2);

			for (const translation of values) {
				assert.equal(translation.text, `${key.namespace} ${translation.languageCode} ${key.keyName.slice(3)}`);
				assert.equal(history.get(translation.id)?.textAfter, translation.text);
			}
		}
	});

	test('reviewed target overwrite replaces review and unreviewed changes are proposed updates', async ({ assert }) => {
		const { project, actor, user } = await setupImport();
		const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });

		await translationService.update({ project, sourceItem: key, languageCode: 'fr', text: 'Titre', actor });
		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem: key,
			languageCode: 'fr',
			actor,
		});
		await translationService.update({ project, sourceItem: key, languageCode: 'de', text: 'Titel', actor });

		const files = { 'fr.json': { title: 'Titre revu' }, 'de.json': { title: 'Titel neu' } };
		const { preview } = await previewFor({ project, user, files });

		assert.equal(preview.rows.find((row) => row.language === 'de')?.outcome, 'update');
		assert.equal(preview.rows.find((row) => row.language === 'fr')?.conflict, 'reviewed_changed');

		await importFiles({
			project,
			user,
			files,
			options: {
				decisions: [{ entry: importEntryId('', 'title', 'fr'), decision: 'overwrite' }],
			},
		});

		const french = await translationOf(project, 'title', 'fr');

		assert.equal(french?.text, 'Titre revu');
		assert.equal(french?.state, 'translated');
		assert.isNull(french?.reviewedBy);
	});

	test('inactive collisions can only be skipped', async ({ assert }) => {
		const { project, actor, user } = await setupImport();
		const archived = await sourceItemService.createKey({ project, data: { keyName: 'old', sourceText: 'Old' }, actor });

		await sourceItemService.archiveKey({ sourceItem: archived, reason: 'Unused', actor });

		const files = { 'fr.json': { old: 'Ancien', fresh: 'Frais' } };
		const entry = importEntryId('', 'old', 'fr');
		const blocked = await previewFor({
			project,
			user,
			files,
			options: { decisions: [{ entry, decision: 'overwrite' }] },
		});

		assert.isNull(blocked.preview.token);
		assert.equal(blocked.preview.rows.find((row) => row.id === entry)?.conflict, 'inactive');
		assert.include(blocked.preview.errors[0].message, "can't be overwritten");

		await importFiles({ project, user, files, options: { decisions: [{ entry, decision: 'skip' }] } });

		assert.isNull(await translationOf(project, 'old', 'fr'));

		const archivedItem = await SourceItem.findOrFail(archived.id);

		assert.equal(archivedItem.lifecycleState, 'archived');
	});

	test('invalid data and mapping errors block apply', async ({ assert }) => {
		const { project, user } = await setupImport();
		const broken = await previewFor({ project, user, files: { 'fr.json': { a: 'x' }, 'de.json': '{"a": 1}' } });

		assert.isNull(broken.preview.token);
		assert.deepEqual(broken.preview.errors, [{ file: 'de.json', message: '"a" must be a string.' }]);

		const unknown = await previewFor({ project, user, files: { 'pt.json': { a: 'x' } } });

		assert.isNull(unknown.preview.files[0].language);
		assert.isNull(unknown.preview.token);
		assert.include(unknown.preview.errors[0].message, 'enabled in this project');

		const duplicate = await previewFor({
			project,
			user,
			files: { 'fr.json': { a: 'x' }, 'fr.yaml': 'b: y\n' },
			options: {
				mappings: [
					{ file: 'fr.json', language: 'fr', namespace: '' },
					{ file: 'fr.yaml', language: 'fr', namespace: ' ' },
				],
			},
		});

		assert.include(duplicate.preview.errors[0].message, 'same language and namespace');

		const remapped = await previewFor({
			project,
			user,
			files: { 'pt.json': { a: 'x' } },
			options: { mappings: [{ file: 'pt.json', language: 'de', namespace: 'billing' }] },
		});

		assert.isString(remapped.preview.token);
		assert.equal(remapped.preview.rows[0].namespace, 'billing');
	});

	test('preview is read-only and a failing write rolls back content, versions, and events', async ({ assert }) => {
		const { project, actor, user } = await setupImport();

		await sourceItemService.createKey({ project, data: { keyName: 'existing', sourceText: 'Existing' }, actor });

		const counts = await contentCounts();
		const files = { 'en.json': { a: 'A', b: 'B' }, 'fr.json': { a: 'Aa', existing: 'Existant' } };
		const { request, preview } = await previewFor({ project, user, files });

		assert.deepEqual(await contentCounts(), counts);

		class FailingTranslationService extends TranslationService {
			override async updateMany(...arguments_: Parameters<TranslationService['updateMany']>): Promise<Translation[]> {
				await super.updateMany(...arguments_);

				throw new Error('Disk full');
			}
		}

		const failing = new ImportService(
			await app.container.make(PermissionResolver),
			new DomainEventService(),
			sourceItemService,
			new FailingTranslationService(await app.container.make(TranslationChanges)),
		);

		await assert.rejects(
			async () => failing.apply({ project, actor: user, request, token: preview.token ?? '' }),
			'Disk full',
		);
		assert.deepEqual(await contentCounts(), counts);
	});

	test('batches database work for large creates, target updates, and source invalidations', async ({
		assert,
		cleanup,
	}) => {
		const { project, user, actor } = await setupImport();
		const entries = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`key${index}`, `Value ${index}`]));
		const connection = database.connection().getWriteClient();
		let queries = 0;

		const onQuery = () => {
			queries += 1;
		};

		connection.on('query', onQuery);

		cleanup(() => {
			connection.removeListener('query', onQuery);
		});

		const measuredImport = async (files: Files, options: Partial<Omit<ImportRequest, 'uploads'>> = {}) => {
			const { request, preview } = await previewFor({ project, user, files, options });

			assert.isString(preview.token);

			queries = 0;

			const summary = await importService.apply({ project, actor: user, request, token: preview.token ?? '' });

			assert.isBelow(queries, 1500, 'a 1,000-entry import must not reload shared state or insert history per entry');

			return summary;
		};

		await measuredImport({ 'fr.json': entries });

		const changed = Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, `${value} changed`]));

		await measuredImport({ 'fr.json': changed });

		const key = await KeyMetadata.query().where('projectId', project.id).where('keyName', 'key0').firstOrFail();
		const sourceItem = await SourceItem.findOrFail(key.sourceItemId);

		await translationService.reviewDecision({ decision: 'review', project, sourceItem, languageCode: 'fr', actor });

		const summary = await measuredImport(
			{ 'en.json': entries },
			{
				decisions: Object.keys(entries).map((keyName) => ({
					entry: importEntryId('', keyName, 'en'),
					decision: 'overwrite',
				})),
			},
		);

		assert.equal(summary.counts.invalidations, 1);

		const outdatedTarget = await translationOf(project, 'key0', 'fr');

		assert.equal(outdatedTarget?.state, 'outdated');

		const lastTarget = await translationOf(project, 'key999', 'fr');

		assert.equal(lastTarget?.text, 'Value 999 changed');
		assert.lengthOf(await TranslationVersion.query().where('importEventId', summary.importEventId), 1001);
	});

	test('stale, tampered, expired, and repeated previews never write twice', async ({ assert }) => {
		const { project, actor, user } = await setupImport();
		const key = await sourceItemService.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });
		const files = { 'fr.json': { title: 'Titre' } };
		const first = await previewFor({ project, user, files });

		await translationService.update({ project, sourceItem: key, languageCode: 'fr', text: 'Autre', actor });

		const stale = await rejection(
			importService.apply({ project, actor: user, request: first.request, token: first.preview.token ?? '' }),
		);

		assert.instanceOf(stale, ImportStaleError);
		assert.equal((stale as ImportStaleError).preview.rows[0].before, 'Autre');

		const fresh = await previewFor({ project, user, files });
		const tampered = `${fresh.preview.token?.slice(0, -2)}xx`;

		assert.instanceOf(
			await rejection(importService.apply({ project, actor: user, request: fresh.request, token: tampered })),
			ImportTokenError,
		);

		const otherSettings = { ...fresh.request, mode: 'create_only' as const };

		assert.instanceOf(
			await rejection(
				importService.apply({ project, actor: user, request: otherSettings, token: fresh.preview.token ?? '' }),
			),
			ImportTokenError,
		);

		const otherUser = await createUserWithGrants(['project.view', 'translation.import'], project);

		assert.instanceOf(
			await rejection(
				importService.apply({ project, actor: otherUser, request: fresh.request, token: fresh.preview.token ?? '' }),
			),
			ImportTokenError,
		);

		const realNow = Date.now;

		Date.now = () => realNow() - 16 * 60 * 1000;

		let expired: Awaited<ReturnType<typeof previewFor>>;

		try {
			expired = await previewFor({ project, user, files });
		} finally {
			Date.now = realNow;
		}

		assert.isString(expired.preview.token);
		assert.instanceOf(
			await rejection(
				importService.apply({ project, actor: user, request: expired.request, token: expired.preview.token ?? '' }),
			),
			ImportTokenError,
		);

		await importService.apply({ project, actor: user, request: fresh.request, token: fresh.preview.token ?? '' });

		const versions = await versionsOf(await translationOf(project, 'title', 'fr'));
		const repeated = await rejection(
			importService.apply({ project, actor: user, request: fresh.request, token: fresh.preview.token ?? '' }),
		);

		assert.instanceOf(repeated, ImportStaleError);
		assert.lengthOf(await versionsOf(await translationOf(project, 'title', 'fr')), versions.length);
		assert.lengthOf(await DomainEvent.query().where('eventType', 'import.completed'), 1);
	});

	for (const format of ['flat-json', 'structured-json', 'flat-yaml', 'structured-yaml'] as const) {
		test(`round-trips ${format} exports into another project`, async ({ assert }) => {
			const { project, actor } = await setupImport();
			const target = await setupImport();
			const fixtures = [
				['', 'auth.title', 'Sign in', 'Se connecter', 'Anmelden'],
				['', 'auth.title.long', 'Sign in now', '  Connexion\nmaintenant ', ''],
				['', '__proto__', 'Proto', 'Prototype', 'Prototyp'],
				['billing/invoices', 'total', 'Total', 'Total TTC', 'Summe'],
				['é space', 'null', 'null', 'true', '123'],
			] as const;

			for (const [namespace, keyName, en, fr, de] of fixtures) {
				const key = await sourceItemService.createKey({ project, data: { keyName, namespace, sourceText: en }, actor });

				await translationService.update({ project, sourceItem: key, languageCode: 'fr', text: fr, actor });
				await translationService.update({ project, sourceItem: key, languageCode: 'de', text: de, actor });
			}

			const selection = {
				languages: ['en', 'fr', 'de'],
				states: ['untranslated', 'translated'] as ('untranslated' | 'translated')[],
				namespaces: [null, 'billing/invoices', 'é space'],
				format,
			};
			const exported = await exportService.download(project, selection, actor);

			await importFiles({ project: target.project, user: target.user, files: { [exported.filename]: exported.body } });

			const reexported = await exportService.download(target.project, selection, target.user);
			const original = unzipSync(exported.body);
			const copy = unzipSync(reexported.body);

			assert.deepEqual(Object.keys(copy).toSorted(compareText), Object.keys(original).toSorted(compareText));

			for (const [path, originalBytes] of Object.entries(original)) {
				assert.equal(Buffer.from(copy[path]).toString(), Buffer.from(originalBytes).toString(), path);
			}

			const names = await KeyMetadata.query().where('projectId', target.project.id).orderBy('keyName');

			assert.deepEqual(
				names.map((item) => [item.namespace, item.keyName]).toSorted(compareRows),
				fixtures.map(([namespace, keyName]) => [namespace, keyName]).toSorted(compareRows),
			);
		});
	}
});

test.group('Translation import (HTTP)', () => {
	test('rejects aggregate upload budgets before document parsing and accepts the exact limit', async ({ client }) => {
		const { project, user } = await setupImport();
		const url = `/projects/${project.id}/import/preview`;
		const paddedFile = (size: number) => {
			const bytes = Buffer.alloc(size, ' ');
			bytes.write('{"title":"Title"}');

			return bytes;
		};
		const half = IMPORT_LIMITS.uploadBytes / 2;
		const preview = (size: number) =>
			multipart({
				request: client.post(url).loginAs(user).withCsrfToken().header('Accept', 'application/json'),
				files: { 'en.json': paddedFile(half), 'fr.json': paddedFile(size) },
				settings: { mode: 'upsert' },
			});

		const rejected = await preview(half + 1);

		rejected.assertStatus(422);
		rejected.assertTextIncludes('Uploads must total 10 MiB or less.');

		const accepted = await preview(half);

		accepted.assertStatus(200);
		accepted.assertBodyContains({ errors: [] });
	});

	test('previews and applies multipart uploads, then lists all project keys', async ({ client, assert, cleanup }) => {
		const { project, actor, user } = await setupImport();

		await sourceItemService.createKey({ project, data: { keyName: 'untouched', sourceText: 'Same' }, actor });

		const files = { 'fr.json': { auth: { title: 'Se connecter' } } };
		const url = `/projects/${project.id}/import`;

		const detected = await multipart({
			request: client.post(`${url}/preview`).loginAs(user).withCsrfToken().header('Accept', 'application/json'),
			files,
			settings: { mode: 'upsert' },
		});

		detected.assertStatus(200);
		assert.isNull(detected.body().token);
		assert.deepEqual(detected.body().files[0], {
			path: 'fr.json',
			format: 'json',
			structure: 'nested',
			entries: 1,
			detectedLanguage: 'fr',
			detectedNamespace: null,
			language: 'fr',
			namespace: '',
		});

		const settings = { mode: 'upsert', mappings: [{ file: 'fr.json', language: 'fr', namespace: '' }] };
		const preview = await multipart({
			request: client.post(`${url}/preview`).loginAs(user).withCsrfToken().header('Accept', 'application/json'),
			files,
			settings,
		});

		preview.assertStatus(200);
		assert.isString(preview.body().token);
		assert.lengthOf(await KeyMetadata.query().where('projectId', project.id), 1);

		const connection = database.connection().getWriteClient();
		let grantReads = 0;
		const onQuery = ({ sql }: { sql: string }) => {
			if (/from ["`]memberships["`]/i.test(sql)) {
				grantReads += 1;
			}
		};

		connection.on('query', onQuery);
		cleanup(() => {
			connection.removeListener('query', onQuery);
		});

		const applied = await multipart({
			request: client.post(url).loginAs(user).withCsrfToken().header('Accept', 'application/json'),
			files,
			settings,
			token: preview.body().token,
		});

		applied.assertStatus(200);
		assert.equal(applied.body().counts.keysCreated, 1);
		assert.equal(grantReads, 2, 'apply rechecks grants after the route guard');

		const repeated = await multipart({
			request: client.post(url).loginAs(user).withCsrfToken().header('Accept', 'application/json'),
			files,
			settings,
			token: preview.body().token,
		});

		repeated.assertStatus(409);
		assert.equal(repeated.body().preview.counts.unchanged, 1);
		assert.equal(grantReads, 4, 'apply rechecks grants before returning a refreshed preview');

		const viewer = await createUserWithGrants(['project.view'], project);

		const listing = await client.get(`/projects/${project.id}/translations`).loginAs(viewer).withInertia();

		listing.assertStatus(200);

		const keys = listing.inertiaProps.keys as { data: { keyName: string }[] };

		assert.deepEqual(
			keys.data.map((key) => key.keyName),
			['auth.title', 'untouched'],
		);

		const other = await setupImport();

		const foreign = await client.get(`/projects/${other.project.id}/translations`).loginAs(other.user).withInertia();

		foreign.assertInertiaPropsContains({ keys: { data: [] } });

		const unchangedTokenless = await multipart({
			request: client.post(url).loginAs(user).withCsrfToken().header('Accept', 'application/json'),
			files,
			settings,
		});

		unchangedTokenless.assertStatus(422);
		unchangedTokenless.assertBodyContains({ errors: [{ field: 'token', rule: 'import' }] });
	});

	test('requires authentication, CSRF, both permissions, and the requested project', async ({ client, assert }) => {
		const { project } = await setupImport();
		const url = `/projects/${project.id}/import`;
		const files = { 'fr.json': { title: 'Titre' } };
		const settings = { mode: 'upsert' };

		const guest = await client.get(url).redirects(0);

		guest.assertHeader('location', '/login');

		for (const grants of [[], ['project.view'], ['translation.import'], ['project.view', 'translation.export']]) {
			const user = grants.length === 0 ? await UserFactory.create() : await createUserWithGrants(grants, project);

			const pageResponse = await client.get(url).loginAs(user);

			const previewResponse = await multipart({
				request: client.post(`${url}/preview`).loginAs(user).withCsrfToken(),
				files,
				settings,
			});
			const applyResponse = await multipart({
				request: client.post(url).loginAs(user).withCsrfToken(),
				files,
				settings,
				token: 'x',
			});

			pageResponse.assertStatus(403);
			previewResponse.assertStatus(403);
			applyResponse.assertStatus(403);
		}

		const outsider = await createUserWithGrants(['project.view', 'translation.import'], await ProjectFactory.create());

		const outsiderResponse = await multipart({
			request: client.post(`${url}/preview`).loginAs(outsider).withCsrfToken(),
			files,
			settings,
		});

		outsiderResponse.assertStatus(403);

		const user = await createUserWithGrants(['project.view', 'translation.import'], project);

		const page = await client.get(url).loginAs(user).withInertia();

		page.assertStatus(200);
		page.assertTextIncludes('projects/import');

		const show = await client.get(`/projects/${project.id}`).loginAs(user).withInertia();

		show.assertInertiaPropsContains({ canImport: true, canExport: false });

		const csrf = await multipart({
			request: client.post(`${url}/preview`).loginAs(user).redirects(0).header('Accept', 'application/json'),
			files,
			settings,
		});

		csrf.assertStatus(302);
		csrf.assertFlashMessage('error', 'Invalid or expired CSRF token');

		const malformed = await client
			.post(`${url}/preview`)
			.loginAs(user)
			.withCsrfToken()
			.header('Accept', 'application/json')
			.file('files[]', Buffer.from('{}'), { filename: 'fr.json' })
			.field('settings', '{not json');

		malformed.assertStatus(422);
		malformed.assertBodyContains({ errors: [{ field: 'settings', rule: 'import' }] });
		assert.lengthOf(await KeyMetadata.query().where('projectId', project.id), 0);
	});

	test('permission changes between preview and apply are rechecked', async ({ client, assert }) => {
		const { project } = await setupImport();
		const user = await createUserWithGrants(['project.view', 'translation.import'], project);
		const files = { 'fr.json': { title: 'Titre' } };
		const settings = { mode: 'upsert', mappings: [{ file: 'fr.json', language: 'fr', namespace: '' }] };
		const preview = await multipart({
			request: client.post(`/projects/${project.id}/import/preview`).loginAs(user).withCsrfToken(),
			files,
			settings,
		});

		await Membership.query().where('userId', user.id).delete();

		const applied = await multipart({
			request: client.post(`/projects/${project.id}/import`).loginAs(user).withCsrfToken(),
			files,
			settings,
			token: preview.body().token,
		});

		applied.assertStatus(403);
		assert.lengthOf(await KeyMetadata.query().where('projectId', project.id), 0);
	});
});
