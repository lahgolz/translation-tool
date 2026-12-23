import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import DomainEvent from '#common/models/domain_event';
import { ProjectFactory } from '#database/factories/project_factory';
import { editorVersion } from '#test-helpers/editor';
import { createUserWithGrants } from '#test-helpers/grants';
import { createFRTranslation } from '#test-helpers/translations';

import Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const sourceItems = await app.container.make(SourceItemService);

test.group('Translation history', () => {
	test('lists and restores history, rejects stale writes and preserves versions', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update'], project);
		const item = await sourceItems.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor: user });
		const base = `/projects/${project.id}/keys/${item.id}/translations/fr`;

		for (const text of ['Premier', 'Second']) {
			await client
				.put(base)
				.loginAs(user)
				.redirects(0)
				.withCsrfToken()
				.form({ ...(await editorVersion(project.id, item.id, 'fr')), text });
		}

		const translation = await Translation.query()
			.where('sourceItemId', item.id)
			.where('languageCode', 'fr')
			.firstOrFail();
		const versions = await TranslationVersion.query().where('translationId', translation.id).orderBy('versionNumber');

		assert.lengthOf(versions, 2);

		const history = await client.get(`${base}/history`).loginAs(user);

		history.assertStatus(200);
		assert.deepEqual(
			history.body().versions.map((entry: { versionNumber: number }) => entry.versionNumber),
			[2, 1],
		);

		const token = await editorVersion(project.id, item.id, 'fr');

		await client
			.post(`${base}/history/${versions[0].id}/restore`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form(token);
		await translation.refresh();

		assert.equal(translation.text, 'Premier');
		assert.equal(translation.versionNumber, 3);

		const restored = await TranslationVersion.query()
			.where('translationId', translation.id)
			.orderBy('versionNumber', 'desc')
			.firstOrFail();

		assert.equal(restored.changeSource, 'restore');
		assert.exists(
			await DomainEvent.query().where('eventType', 'translation.restored').where('entityId', translation.id).first(),
		);

		await client
			.post(`${base}/history/${versions[1].id}/restore`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form(token);
		await translation.refresh();

		assert.equal(translation.versionNumber, 3);
		assert.equal(translation.text, 'Premier');
	});
	test('source restoration invalidates reviewed targets and archived items reject restore', async ({
		client,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'source_item.update'], project);
		const item = await sourceItems.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Original' },
			actor: user,
		});

		await sourceItems.updateSourceText({
			project,
			sourceItem: item,
			newText: 'Changed',
			actor: user,
			options: { minorChange: false },
		});

		const target = await createFRTranslation(item, { updatedBy: user.id });
		const translations = await app.container.make(TranslationService);

		await translations.reviewDecision({
			decision: 'review',
			project,
			sourceItem: item,
			languageCode: 'fr',
			actor: user,
		});

		const source = await Translation.query().where('sourceItemId', item.id).where('languageCode', 'en').firstOrFail();
		const first = await TranslationVersion.query()
			.where('translationId', source.id)
			.orderBy('versionNumber')
			.firstOrFail();
		const path = `/projects/${project.id}/keys/${item.id}/translations/en/history/${first.id}/restore`;

		await client
			.post(path)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form(await editorVersion(project.id, item.id, 'en'));
		await source.refresh();
		await target.refresh();

		assert.equal(source.text, 'Original');
		assert.equal(target.state, 'outdated');

		await sourceItems.archiveKey({ sourceItem: item, reason: 'Archived', actor: user });

		const before = source.versionNumber;

		await client
			.post(path)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form(await editorVersion(project.id, item.id, 'en'));
		await source.refresh();

		assert.equal(source.versionNumber, before);
	});
	test('rejects a reviewed version without review permission and rejects another translation’s version', async ({
		client,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update'], project);
		const item = await sourceItems.createKey({ project, data: { keyName: 'title', sourceText: 'Title' }, actor: user });
		const target = await createFRTranslation(item, { updatedBy: user.id });
		const translations = await app.container.make(TranslationService);

		await translations.reviewDecision({
			decision: 'review',
			project,
			sourceItem: item,
			languageCode: 'fr',
			actor: user,
		});
		await target.refresh();

		const reviewed = await TranslationVersion.query()
			.where('translationId', target.id)
			.orderBy('versionNumber', 'desc')
			.firstOrFail();
		const source = await Translation.query().where('sourceItemId', item.id).where('languageCode', 'en').firstOrFail();
		const foreign = await TranslationVersion.query().where('translationId', source.id).firstOrFail();
		const base = `/projects/${project.id}/keys/${item.id}/translations/fr/history`;

		for (const id of [reviewed.id, foreign.id]) {
			await client
				.post(`${base}/${id}/restore`)
				.loginAs(user)
				.redirects(0)
				.withCsrfToken()
				.form(await editorVersion(project.id, item.id, 'fr'));
		}

		await target.refresh();

		assert.equal(target.versionNumber, reviewed.versionNumber);
		assert.equal(target.state, 'reviewed');
		assert.isNull(
			await DomainEvent.query().where('eventType', 'translation.restored').where('entityId', target.id).first(),
		);
	});
});
