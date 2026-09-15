import UpdateKeyAction from '#source_items/actions/update_key_action';
import KeyMetadata from '#source_items/models/key_metadata';
import Translation from '#source_items/models/translation';
import TranslationVersion from '#source_items/models/translation_version';
import SourceItemService from '#source_items/services/source_item_service';
import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';

const sourceItemService = await app.container.make(SourceItemService);
const updateKeyAction = await app.container.make(UpdateKeyAction);

test.group('UpdateKeyAction', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('rejects updates to inactive keys before starting a transaction', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		sourceItem.lifecycleState = 'archived';

		await assert.rejects(
			async () =>
				updateKeyAction.handle(project, sourceItem, { keyName: 'auth.heading' }, actor, {
					canRename: true,
					canEditMetadata: true,
				}),
			/Only active keys can be updated\./,
		);
	});

	test('allows renaming without changing metadata or source text', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await sourceItem.load('keyMetadata');
		await sourceItem.load('translations');

		await updateKeyAction.handle(
			project,
			sourceItem,
			{
				keyName: 'auth.heading',
				namespace: 'checkout',
				sourceText: 'Log in',
				description: 'Heading',
				tags: 'auth, heading',
				characterLimit: 80,
			},
			actor,
			{ canRename: true, canEditMetadata: false },
		);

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
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await sourceItem.load('keyMetadata');
		await sourceItem.load('translations');

		await updateKeyAction.handle(
			project,
			sourceItem,
			{
				keyName: 'auth.title',
				namespace: null,
				sourceText: 'Sign in.',
				description: '  Login heading  ',
				tags: ' auth, , heading ',
				characterLimit: 40,
				minorChange: true,
			},
			actor,
			{ canRename: false, canEditMetadata: true },
		);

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
