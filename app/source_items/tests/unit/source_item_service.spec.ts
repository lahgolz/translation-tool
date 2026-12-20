import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';

import DomainEvent from '#common/models/domain_event';
import { ProjectFactory } from '#database/factories/project_factory';
import { TranslationFactory } from '#database/factories/translation_factory';
import { UserFactory } from '#database/factories/user_factory';
import { ProjectService } from '#projects/services/project_service';

import KeyMetadata from '../../models/key_metadata.ts';
import SourceItem from '../../models/source_item.ts';
import Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const projectService = await app.container.make(ProjectService);
const sourceItemService = await app.container.make(SourceItemService);

test.group('SourceItemService', () => {
	test('creates exactly one source item, one key metadata row, and a source translation', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		assert.equal(sourceItem.type, 'key');
		assert.equal(sourceItem.lifecycleState, 'active');
		assert.equal(sourceItem.projectId, project.id);

		const keyMetadataRows = await KeyMetadata.query().where('sourceItemId', sourceItem.id);

		assert.lengthOf(keyMetadataRows, 1);
		assert.equal(keyMetadataRows[0]?.keyName, 'auth.title');

		const sourceItemRows = await SourceItem.query().where('id', sourceItem.id);

		assert.lengthOf(sourceItemRows, 1);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		assert.equal(sourceTranslation.text, 'Sign in');
		assert.equal(sourceTranslation.state, 'translated');
	});

	test('rejects a duplicate key name within the same project and namespace', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		await sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in' }, actor });

		await assert.rejects(async () =>
			sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in again' }, actor }),
		);
	});

	test('allows the same key name in a different namespace', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		await sourceItemService.createKey({
			project,
			data: { keyName: 'title', namespace: 'auth', sourceText: 'Sign in' },
			actor,
		});

		const second = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', namespace: 'checkout', sourceText: 'Buy now' },
			actor,
		});

		assert.exists(second.id);
	});

	test('renaming a key does not create a new source item and preserves attached translations', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});
		const translation = await TranslationFactory.merge({ sourceItemId: sourceItem.id, languageCode: 'fr' }).create();

		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: { keyName: 'auth.heading' },
			actor,
			permissions: { canRename: true, canEditMetadata: false },
		});

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.equal(keyMetadata.sourceItemId, sourceItem.id);
		assert.equal(keyMetadata.keyName, 'auth.heading');

		await translation.refresh();

		assert.equal(translation.sourceItemId, sourceItem.id);

		const sourceItemRows = await SourceItem.query().where('projectId', project.id);

		assert.lengthOf(sourceItemRows, 1);
	});

	test('rejects renaming into a name that already exists in the same namespace', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		await sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in' }, actor });

		const second = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.subtitle', sourceText: 'Welcome back' },
			actor,
		});

		await assert.rejects(async () =>
			sourceItemService.updateKey({
				project,
				sourceItem: second,
				data: { keyName: 'auth.title' },
				actor,
				permissions: { canRename: true, canEditMetadata: false },
			}),
		);
	});

	test('records the source edit actor and rejects duplicate source changes before writing', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const editor = await UserFactory.create();
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Sign in' },
			actor,
		});

		await assert.rejects(
			async () =>
				sourceItemService.updateSourceTexts({
					project,
					inputs: [
						{ sourceItemId: item.id, text: 'First', minorChange: false },
						{ sourceItemId: item.id, text: 'Second', minorChange: false },
					],
					actor: editor,
				}),
			/only once/,
		);

		const unchanged = await sourceItemService.updateSourceText({
			project,
			sourceItem: item,
			newText: 'Sign in',
			actor: editor,
			options: {
				minorChange: false,
			},
		});

		assert.equal(unchanged.versionNumber, 1);
		assert.equal(unchanged.updatedBy, actor.id);

		const updated = await sourceItemService.updateSourceText({
			project,
			sourceItem: item,
			newText: 'Log in',
			actor: editor,
			options: { minorChange: false },
		});

		assert.equal(updated.updatedBy, editor.id);

		const versions = await TranslationVersion.query().where('translationId', updated.id).orderBy('versionNumber');

		assert.deepEqual(
			versions.map((version) => [version.versionNumber, version.textAfter, version.changedBy]),
			[
				[1, 'Sign in', actor.id],
				[2, 'Log in', editor.id],
			],
		);
	});

	test('non-minor source text change flags reviewed and approved translations, leaves others alone', async ({
		assert,
	}) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});
		const reviewed = await TranslationFactory.merge({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			state: 'reviewed',
		}).create();
		const approved = await TranslationFactory.merge({
			sourceItemId: sourceItem.id,
			languageCode: 'de',
			state: 'approved',
		}).create();
		const untranslated = await TranslationFactory.merge({
			sourceItemId: sourceItem.id,
			languageCode: 'es',
			state: 'untranslated',
		}).create();

		await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Log in',
			actor,
			options: { minorChange: false },
		});

		await reviewed.refresh();
		await approved.refresh();
		await untranslated.refresh();

		assert.equal(reviewed.state, 'outdated');
		assert.equal(approved.state, 'outdated');
		assert.equal(untranslated.state, 'untranslated');

		const version = await TranslationVersion.query().where('translationId', reviewed.id).firstOrFail();

		assert.equal(version.stateBefore, 'reviewed');
		assert.equal(version.stateAfter, 'outdated');
		assert.equal(version.changeSource, 'source_change');

		const outdatedEvents = await DomainEvent.query().where('eventType', 'translation.outdated').orderBy('id', 'asc');

		assert.lengthOf(outdatedEvents, 2);
		assert.equal(outdatedEvents[0]?.metadata.newState, 'outdated');

		const untouchedVersions = await TranslationVersion.query().where('translationId', untranslated.id);

		assert.lengthOf(untouchedVersions, 0);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		assert.equal(sourceTranslation.text, 'Log in');
		assert.equal(sourceTranslation.state, 'translated');
	});

	test('minor source text change does not touch translations', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});
		const reviewed = await TranslationFactory.merge({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			state: 'reviewed',
		}).create();

		await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Sign in.',
			actor,
			options: { minorChange: true },
		});
		await reviewed.refresh();

		assert.equal(reviewed.state, 'reviewed');

		const versions = await TranslationVersion.query().where('translationId', reviewed.id);

		assert.lengthOf(versions, 0);
	});

	test('updating the source text never flags the source language translation itself', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});
		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		sourceTranslation.state = 'approved';

		await sourceTranslation.save();
		await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Log in',
			actor,
			options: { minorChange: false },
		});
		await sourceTranslation.refresh();

		assert.equal(sourceTranslation.state, 'translated');
	});

	test('editing reviewed or approved source text requires review again and keeps the decision in history', async ({
		assert,
	}) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});
		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		sourceTranslation.state = 'approved';
		sourceTranslation.reviewedBy = actor.id;
		sourceTranslation.reviewedAt = DateTime.now();
		sourceTranslation.approvedBy = actor.id;
		sourceTranslation.approvedAt = DateTime.now();

		await sourceTranslation.save();
		await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Sign in.',
			actor,
			options: { minorChange: true },
		});
		await sourceTranslation.refresh();

		assert.equal(sourceTranslation.state, 'translated');
		assert.isNull(sourceTranslation.reviewedBy);
		assert.isNull(sourceTranslation.reviewedAt);
		assert.isNull(sourceTranslation.approvedBy);
		assert.isNull(sourceTranslation.approvedAt);

		const version = await TranslationVersion.query()
			.where('translationId', sourceTranslation.id)
			.andWhere('versionNumber', sourceTranslation.versionNumber)
			.firstOrFail();

		assert.equal(version.stateBefore, 'approved');
		assert.equal(version.stateAfter, 'translated');
	});

	test('changing the project default language derives a new source with no data mutation', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await projectService.setDefaultLanguage(project, 'fr');

		const frTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'fr')
			.first();

		assert.isNull(frTranslation);

		const enTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'en')
			.firstOrFail();

		assert.equal(enTranslation.text, 'Sign in');
	});

	test('creates the new source translation when updating after a default language change', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await projectService.setDefaultLanguage(project, 'fr');
		await project.refresh();

		const sourceTranslation = await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Log in',
			actor,
			options: {
				minorChange: false,
			},
		});

		assert.equal(sourceTranslation.languageCode, 'fr');
		assert.equal(sourceTranslation.text, 'Log in');
		assert.equal(sourceTranslation.versionNumber, 1);
		assert.equal(sourceTranslation.lastSourceVersionSeen, 1);
	});

	test('changing the project default language to an already-translated language makes it the source', async ({
		assert,
	}) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await TranslationFactory.merge({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'reviewed',
		}).create();

		await projectService.setDefaultLanguage(project, 'fr');
		await project.refresh();

		const source = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		assert.equal(source.languageCode, 'fr');
		assert.equal(source.text, 'Se connecter');
	});

	test('archiving and restoring a key toggles its lifecycle state', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		const archived = await sourceItemService.archiveKey({ sourceItem, reason: 'No longer used', actor });

		assert.equal(archived.lifecycleState, 'archived');

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.equal(keyMetadata.archiveReason, 'No longer used');
		assert.exists(keyMetadata.archivedAt);
		assert.equal(keyMetadata.archivedBy, actor.id);

		const restored = await sourceItemService.restore({
			sourceItem: archived,
			actor,
			permissions: { canArchive: true, canTrash: false },
		});

		assert.equal(restored.lifecycleState, 'active');
	});

	test('trashing and restoring a key toggles its lifecycle state', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		const trashed = await sourceItemService.trashKey(sourceItem, actor);

		assert.equal(trashed.lifecycleState, 'trashed');

		const restored = await sourceItemService.restore({
			sourceItem: trashed,
			actor,
			permissions: { canArchive: false, canTrash: true },
		});

		assert.equal(restored.lifecycleState, 'active');
	});

	test('records real lifecycle changes once and rejects a different inactive transition', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.archiveKey({ sourceItem: item, reason: 'First reason', actor });
		await sourceItemService.archiveKey({ sourceItem: item, reason: 'Retried reason', actor });

		await assert.rejects(async () => sourceItemService.trashKey(item, actor), /from archived to trashed/);

		const metadata = await KeyMetadata.findByOrFail('sourceItemId', item.id);

		assert.equal(metadata.archiveReason, 'First reason');

		const permissions = { canArchive: true, canTrash: false };

		await sourceItemService.restore({ sourceItem: item, actor, permissions });
		await sourceItemService.restore({ sourceItem: item, actor, permissions });

		const events = await DomainEvent.query()
			.where('entityId', item.id)
			.where('entityType', 'source_item')
			.orderBy('id');

		assert.deepEqual(
			events.map((event) => event.eventType),
			['source_item.created', 'source_item.archived', 'source_item.restored'],
		);
	});

	test('creates a key with a character limit', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 40 },
			actor,
		});

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.equal(keyMetadata.characterLimit, 40);
	});

	test('creating a key with no character limit defaults to null', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.isNull(keyMetadata.characterLimit);
	});

	test('updates a key character limit', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: { characterLimit: 80 },
			actor,
			permissions: { canRename: false, canEditMetadata: true },
		});

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.equal(keyMetadata.characterLimit, 80);
	});

	test('clears a key character limit by setting it to null', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 40 },
			actor,
		});

		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: { characterLimit: null },
			actor,
			permissions: { canRename: false, canEditMetadata: true },
		});

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.isNull(keyMetadata.characterLimit);
	});

	test('records a domain event for trashing a key', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.trashKey(sourceItem, actor);

		const event = await DomainEvent.query()
			.where('entityId', sourceItem.id)
			.andWhere('eventType', 'source_item.trashed')
			.first();

		assert.exists(event);
	});

	test('records domain events for create, rename, update, archive, and restore', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: { keyName: 'auth.heading' },
			actor,
			permissions: { canRename: true, canEditMetadata: false },
		});
		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: { description: 'Login screen title' },
			actor,
			permissions: { canRename: false, canEditMetadata: true },
		});

		const archived = await sourceItemService.archiveKey({ sourceItem, reason: 'Cleanup', actor });

		await sourceItemService.restore({
			sourceItem: archived,
			actor,
			permissions: { canArchive: true, canTrash: false },
		});

		const events = await DomainEvent.query().where('entityId', sourceItem.id).orderBy('id', 'asc');
		const eventTypes = events.map((event) => event.eventType);

		assert.deepEqual(eventTypes, [
			'source_item.created',
			'key.renamed',
			'source_item.updated',
			'source_item.archived',
			'source_item.restored',
		]);
	});

	test('normalizes optional metadata', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: {
				keyName: 'auth.title',
				sourceText: 'Sign in',
				description: 'Login title',
				tags: ' auth, , heading ',
				characterLimit: 40,
			},
			actor,
		});
		const metadata = await KeyMetadata.findByOrFail('sourceItemId', sourceItem.id);

		assert.equal(metadata.namespace, '');
		assert.equal(metadata.description, 'Login title');
		assert.deepEqual(metadata.tags, ['auth', 'heading']);
		assert.equal(metadata.characterLimit, 40);
	});

	test('defaults missing tags to an empty array', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});
		const metadata = await KeyMetadata.findByOrFail('sourceItemId', sourceItem.id);

		assert.deepEqual(metadata.tags, []);
	});

	test('rejects key updates when a stale model still says the key is active', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.archiveKey({ sourceItem, reason: 'No longer in use', actor });

		assert.equal(sourceItem.lifecycleState, 'active');

		await assert.rejects(
			async () =>
				sourceItemService.updateKey({
					project,
					sourceItem,
					data: { keyName: 'auth.heading' },
					actor,
					permissions: {
						canRename: true,
						canEditMetadata: true,
					},
				}),
			/Only active keys can be updated\./,
		);
	});

	test('allows renaming without changing metadata or source text', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItem.load('keyMetadata');
		await sourceItem.load('translations');

		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: {
				keyName: 'auth.heading',
				namespace: 'checkout',
				sourceText: 'Log in',
				description: 'Heading',
				tags: 'auth, heading',
				characterLimit: 80,
			},
			actor,
			permissions: { canRename: true, canEditMetadata: false },
		});

		const metadata = await KeyMetadata.findByOrFail('sourceItemId', sourceItem.id);
		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		assert.equal(metadata.keyName, 'auth.heading');
		assert.equal(metadata.namespace, '');
		assert.isNull(metadata.description);
		assert.deepEqual(metadata.tags, []);
		assert.isNull(metadata.characterLimit);
		assert.equal(sourceTranslation.text, 'Sign in');
	});

	test('normalizes metadata and forwards minor source changes', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItem.load('keyMetadata');
		await sourceItem.load('translations');

		await sourceItemService.updateKey({
			project,
			sourceItem,
			data: {
				keyName: 'auth.title',
				namespace: null,
				sourceText: 'Sign in.',
				description: '  Login heading  ',
				tags: ' auth, , heading ',
				characterLimit: 40,
				minorChange: true,
			},
			actor,
			permissions: { canRename: false, canEditMetadata: true },
		});

		const metadata = await KeyMetadata.findByOrFail('sourceItemId', sourceItem.id);
		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();
		const version = await TranslationVersion.query()
			.where('translationId', sourceTranslation.id)
			.andWhere('versionNumber', 2)
			.firstOrFail();

		assert.equal(metadata.description, 'Login heading');
		assert.deepEqual(metadata.tags, ['auth', 'heading']);
		assert.equal(metadata.characterLimit, 40);
		assert.equal(sourceTranslation.text, 'Sign in.');
		assert.equal(version.reason, 'Minor source text edit');
	});
});
