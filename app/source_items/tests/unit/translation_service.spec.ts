import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';

import DomainEvent from '#common/models/domain_event';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createFRTranslation } from '#test-helpers/translations';

import Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const sourceItemService = await app.container.make(SourceItemService);
const translationService = await app.container.make(TranslationService);

async function createSourceItem() {
	const project = await ProjectFactory.create();

	await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

	const actor = await UserFactory.create();
	const sourceItem = await sourceItemService.createKey({
		project,
		data: { keyName: 'auth.title', sourceText: 'Sign in' },
		actor,
	});

	return { actor, project, sourceItem };
}

test.group('TranslationService', () => {
	test('does not create a version or event for an unchanged translation', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translation = await createFRTranslation(sourceItem, { updatedBy: actor.id });

		const result = await translationService.update({
			project,
			sourceItem,
			languageCode: 'fr',
			text: 'Se connecter',
			actor,
		});

		assert.equal(result.id, translation.id);
		assert.equal(result.versionNumber, 1);
		assert.lengthOf(await TranslationVersion.query().where('translationId', translation.id), 0);
		assert.lengthOf(
			await DomainEvent.query().where('eventType', 'translation.updated').andWhere('entityId', translation.id),
			0,
		);
	});

	test('rejects duplicate target changes and duplicate persisted versions', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translation = await translationService.update({
			project,
			sourceItem,
			languageCode: 'fr',
			text: 'Se connecter',
			actor,
		});

		await assert.rejects(
			async () =>
				translationService.updateMany({
					project,
					inputs: [
						{ sourceItemId: sourceItem.id, languageCode: 'fr', text: 'First' },
						{ sourceItemId: sourceItem.id, languageCode: 'fr', text: 'Second' },
					],
					actor,
				}),
			/only once/,
		);

		await translation.refresh();

		assert.equal(translation.text, 'Se connecter');
		assert.equal(translation.versionNumber, 1);

		await assert.rejects(
			async () =>
				database.transaction(async (client) =>
					TranslationVersion.create(
						{
							translationId: translation.id,
							versionNumber: 1,
							textAfter: 'Duplicate',
							stateAfter: 'translated',
							changeSource: 'manual_edit',
						},
						{ client },
					),
				),
			/translation_versions/,
		);
		assert.lengthOf(await TranslationVersion.query().where('translationId', translation.id), 1);
	});

	test('clears review and approval metadata when a translation changes', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const reviewer = await UserFactory.create();
		const translation = await createFRTranslation(sourceItem, {
			state: 'approved',
			reviewedBy: reviewer.id,
			reviewedAt: DateTime.now().minus({ days: 1 }),
			approvedBy: reviewer.id,
			approvedAt: DateTime.now().minus({ days: 1 }),
			updatedBy: reviewer.id,
		});

		await translationService.update({ project, sourceItem, languageCode: 'fr', text: 'Connectez-vous', actor });
		await translation.refresh();

		assert.equal(translation.text, 'Connectez-vous');
		assert.equal(translation.state, 'translated');
		assert.equal(translation.versionNumber, 2);
		assert.isNull(translation.reviewedBy);
		assert.isNull(translation.reviewedAt);
		assert.isNull(translation.approvedBy);
		assert.isNull(translation.approvedAt);
		assert.equal(translation.updatedBy, actor.id);

		const version = await TranslationVersion.query()
			.where('translationId', translation.id)
			.andWhere('versionNumber', 2)
			.firstOrFail();

		assert.equal(version.textBefore, 'Se connecter');
		assert.equal(version.textAfter, 'Connectez-vous');
		assert.equal(version.stateBefore, 'approved');
		assert.equal(version.stateAfter, 'translated');
	});

	test('preserves approved translations and history on an unchanged save', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const approvedAt = DateTime.utc().startOf('second');
		const translation = await createFRTranslation(sourceItem, {
			state: 'approved',
			reviewedBy: actor.id,
			approvedBy: actor.id,
			approvedAt,
		});

		await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Sign in.',
			actor,
			options: { minorChange: true },
		});
		await translationService.update({ project, sourceItem, languageCode: 'fr', text: 'Se connecter', actor });
		await translation.refresh();

		assert.equal(translation.state, 'approved');
		assert.equal(translation.approvedBy, actor.id);
		assert.equal(translation.approvedAt?.toMillis(), approvedAt.toMillis());
		assert.isNull(translation.lastSourceLanguageSeen);
		assert.equal(translation.versionNumber, 1);
		assert.lengthOf(await TranslationVersion.query().where('translationId', translation.id), 0);
	});

	test('records a deliberate confirmation of unchanged outdated text against the source text revision', async ({
		assert,
	}) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translation = await createFRTranslation(sourceItem, { state: 'reviewed', reviewedBy: actor.id });

		await sourceItemService.updateSourceText({
			project,
			sourceItem,
			newText: 'Log in',
			actor,
			options: { minorChange: false },
		});
		await translationService.reviewDecision({ decision: 'review', project, sourceItem, languageCode: 'en', actor });
		await translationService.update({ project, sourceItem, languageCode: 'fr', text: 'Se connecter', actor });
		await translation.refresh();

		assert.equal(translation.state, 'outdated');
		assert.equal(translation.versionNumber, 2);

		await translationService.update({
			project,
			sourceItem,
			languageCode: 'fr',
			text: 'Se connecter',
			actor,
			client: undefined,
			options: {
				confirmUnchanged: true,
			},
		});
		await translation.refresh();

		assert.equal(translation.versionNumber, 3);
		assert.equal(translation.lastSourceLanguageSeen, 'en');
		assert.equal(translation.lastSourceVersionSeen, 2);
		assert.equal(translation.state, 'translated');
		assert.isNull(translation.reviewedBy);

		const version = await TranslationVersion.query()
			.where('translationId', translation.id)
			.where('versionNumber', 3)
			.firstOrFail();
		const event = await DomainEvent.query()
			.where('entityId', translation.id)
			.where('eventType', 'translation.updated')
			.firstOrFail();

		assert.equal(version.reason, 'Unchanged translation confirmed');
		assert.deepInclude(event.metadata, {
			previousText: version.textBefore,
			newText: version.textAfter,
			previousState: version.stateBefore,
			newState: version.stateAfter,
		});
	});

	test('distinguishes source languages with the same text revision after a default change', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();

		await project.related('languages').create({ languageCode: 'de' });
		await translationService.update({ project, sourceItem, languageCode: 'de', text: 'Anmelden', actor });

		const french = await translationService.update({
			project,
			sourceItem,
			languageCode: 'fr',
			text: 'Se connecter',
			actor,
		});

		assert.equal(french.lastSourceLanguageSeen, 'en');
		assert.equal(french.lastSourceVersionSeen, 1);

		project.defaultLanguage = 'de';

		await project.save();
		await french.refresh();

		assert.equal(french.lastSourceLanguageSeen, 'en');
		assert.equal(french.versionNumber, 1);

		await translationService.reviewDecision({ decision: 'review', project, sourceItem, languageCode: 'fr', actor });
		await french.refresh();

		assert.equal(french.lastSourceLanguageSeen, 'de');
		assert.equal(french.lastSourceVersionSeen, 1);
	});

	test('rejects updates to the default language', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();

		await assert.rejects(
			async () =>
				translationService.update({
					project,
					sourceItem,
					languageCode: project.defaultLanguage,
					text: 'Log in',
					actor,
				}),
			/The default language is managed as source text\./,
		);
	});

	test('reviews and approves source text without touching target translations', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const target = await createFRTranslation(sourceItem, { updatedBy: actor.id });
		const source = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem,
			languageCode: project.defaultLanguage,
			actor,
		});
		await source.refresh();

		assert.equal(source.state, 'reviewed');
		assert.equal(source.reviewedBy, actor.id);
		assert.equal(source.versionNumber, 2);

		await translationService.reviewDecision({
			decision: 'approve',
			project,
			sourceItem,
			languageCode: project.defaultLanguage,
			actor,
		});
		await source.refresh();

		assert.equal(source.state, 'approved');
		assert.equal(source.approvedBy, actor.id);

		const version = await TranslationVersion.query()
			.where('translationId', source.id)
			.andWhere('versionNumber', 3)
			.firstOrFail();

		assert.equal(version.stateBefore, 'reviewed');
		assert.equal(version.stateAfter, 'approved');
		assert.equal(version.changeSource, 'review');

		const event = await DomainEvent.query()
			.where('eventType', 'translation.approved')
			.andWhere('entityId', source.id)
			.firstOrFail();

		assert.include(event.summary, 'Source text');

		await target.refresh();

		assert.equal(target.state, 'translated');
		assert.equal(target.versionNumber, 1);
	});

	test('sends reviewed source text back to translated', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();

		await translationService.reviewDecision({
			decision: 'review',
			project,
			sourceItem,
			languageCode: project.defaultLanguage,
			actor,
		});

		const source = await translationService.reviewDecision({
			decision: 'request_changes',
			project,
			sourceItem,
			languageCode: project.defaultLanguage,
			actor,
			reason: 'Typo in the text.',
		});

		assert.equal(source.state, 'translated');
		assert.isNull(source.reviewedBy);
		assert.isNull(source.reviewedAt);
	});

	test('rejects invalid source review transitions', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();

		await assert.rejects(
			async () =>
				translationService.reviewDecision({
					decision: 'approve',
					project,
					sourceItem,
					languageCode: project.defaultLanguage,
					actor,
				}),
			/Cannot approve a source text in the translated state\./,
		);
	});

	test('marks a translated target as reviewed with history and an event', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translation = await createFRTranslation(sourceItem, { updatedBy: actor.id });

		await translationService.reviewDecision({ decision: 'review', project, sourceItem, languageCode: 'fr', actor });
		await translation.refresh();

		assert.equal(translation.state, 'reviewed');
		assert.equal(translation.reviewedBy, actor.id);
		assert.exists(translation.reviewedAt);
		assert.equal(translation.versionNumber, 2);

		const version = await TranslationVersion.query()
			.where('translationId', translation.id)
			.where('versionNumber', 2)
			.firstOrFail();

		assert.equal(version.textBefore, 'Se connecter');
		assert.equal(version.textAfter, 'Se connecter');
		assert.equal(version.stateBefore, 'translated');
		assert.equal(version.stateAfter, 'reviewed');
		assert.equal(version.changeSource, 'review');

		const event = await DomainEvent.query()
			.where('eventType', 'translation.reviewed')
			.andWhere('entityId', translation.id)
			.firstOrFail();

		assert.equal(event.metadata.newState, 'reviewed');
	});

	test('approves only reviewed translations and records the approver', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translation = await createFRTranslation(sourceItem, {
			state: 'reviewed',
			reviewedBy: actor.id,
			reviewedAt: DateTime.now(),
		});

		await translationService.reviewDecision({ decision: 'approve', project, sourceItem, languageCode: 'fr', actor });
		await translation.refresh();

		assert.equal(translation.state, 'approved');
		assert.equal(translation.approvedBy, actor.id);
		assert.exists(translation.approvedAt);
		assert.equal(translation.versionNumber, 2);

		const event = await DomainEvent.query()
			.where('eventType', 'translation.approved')
			.andWhere('entityId', translation.id)
			.firstOrFail();

		assert.equal(event.metadata.previousState, 'reviewed');
	});

	test('sends a reviewed translation back to translated with a reason', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translation = await createFRTranslation(sourceItem, {
			state: 'reviewed',
			reviewedBy: actor.id,
			reviewedAt: DateTime.now(),
		});

		await translationService.reviewDecision({
			decision: 'request_changes',
			project,
			sourceItem,
			languageCode: 'fr',
			actor,
			reason: 'Use the formal phrasing.',
		});
		await translation.refresh();

		assert.equal(translation.state, 'translated');
		assert.isNull(translation.reviewedBy);
		assert.isNull(translation.reviewedAt);

		const version = await TranslationVersion.query()
			.where('translationId', translation.id)
			.where('versionNumber', 2)
			.firstOrFail();

		assert.equal(version.reason, 'Use the formal phrasing.');
		assert.equal(version.changeSource, 'review');
	});

	test('rejects invalid review transitions and empty translations', async ({ assert }) => {
		const { actor, project, sourceItem } = await createSourceItem();
		const translated = await createFRTranslation(sourceItem);

		await assert.rejects(
			async () =>
				translationService.reviewDecision({ decision: 'approve', project, sourceItem, languageCode: 'fr', actor }),
			/Cannot approve a translation in the translated state\./,
		);

		translated.text = '';

		await translated.save();

		await assert.rejects(
			async () =>
				translationService.reviewDecision({ decision: 'review', project, sourceItem, languageCode: 'fr', actor }),
			/Only translations with text can be reviewed\./,
		);
	});
});
