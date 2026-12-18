import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import { test } from '@japa/runner';
import { setTimeout as delay } from 'node:timers/promises';

import { ProjectFactory } from '#database/factories/project_factory';
import { createUserWithGrants } from '#test-helpers/grants';

import type { ImportSummary } from '../../lib/types.ts';
import DomainEvent from '../../models/domain_event.ts';
import type Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { ImportService, ImportStaleError, type ImportRequest } from '../../services/import_service.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const imports = await app.container.make(ImportService);
const sourceItems = await app.container.make(SourceItemService);
const translations = await app.container.make(TranslationService);

async function waitForProjectLock() {
	for (let attempt = 0; attempt < 100; attempt += 1) {
		const { rows } = await database.rawQuery<{ rows: { waiting: boolean }[] }>(`
			select exists (
				select 1 from pg_stat_activity
				where datname = current_database()
				  and wait_event_type = 'Lock'
				  and query like '%from "projects"%for update%'
			) as waiting
		`);

		if (rows[0].waiting) {
			return;
		}

		await delay(50);
	}

	throw new Error('The import never waited for the project lock.');
}

test.group('Concurrent import and editor writes', () => {
	test('rejects a stale import after a competing editor write commits', async ({ assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		await project.load('languages');

		const actor = await createUserWithGrants(['project.view', 'translation.import', 'translation.update'], project);
		const key = await sourceItems.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor });

		await translations.update({ project, sourceItem: key, languageCode: 'fr', text: 'Original', actor });

		const request: ImportRequest = {
			mode: 'upsert',
			uploads: [{ name: 'fr.json', bytes: Buffer.from('{"title":"From import"}') }],
			mappings: [{ file: 'fr.json', language: 'fr', namespace: '' }],
		};
		const { token } = await imports.preview(project, actor, request);

		if (!token) {
			throw new Error('Expected an applicable import preview.');
		}

		const transaction = await database.transaction();
		let edited: Translation;
		let applying: Promise<[PromiseSettledResult<ImportSummary>]> | undefined;

		try {
			edited = await translations.update({
				project,
				sourceItem: key,
				languageCode: 'fr',
				text: 'From editor',
				actor,
				client: transaction,
			});
			applying = Promise.allSettled([imports.apply({ project, actor, request, token })]);

			await waitForProjectLock();
			await transaction.commit();
		} finally {
			if (!transaction.isCompleted) {
				await transaction.rollback();
			}

			await applying;
		}

		const [result] = await applying;

		assert.equal(result.status, 'rejected');
		assert.instanceOf(result.status === 'rejected' ? result.reason : null, ImportStaleError);

		await edited.refresh();

		assert.equal(edited.text, 'From editor');

		const versions = await TranslationVersion.query().where('translationId', edited.id).orderBy('versionNumber');

		assert.deepEqual(
			versions.map(({ textAfter }) => textAfter),
			['Original', 'From editor'],
		);

		const importEvents = await DomainEvent.query()
			.where('projectId', project.id)
			.where('eventType', 'import.completed');

		assert.isEmpty(importEvents);

		const editEvents = await DomainEvent.query()
			.where('projectId', project.id)
			.where('eventType', 'translation.updated');

		assert.lengthOf(editEvents, 2);
	}).skip(database.connection().dialect.name !== 'postgres', 'Requires independent PostgreSQL row locks');
});
