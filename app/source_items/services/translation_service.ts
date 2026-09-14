import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';

import Project from '#projects/models/project';
import User from '#users/models/user';

import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import TranslationVersion from '../models/translation_version.ts';
import domainEventService from './domain_event_service.ts';

export class TranslationService {
	async update(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		text: string,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<Translation> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.update(project, sourceItem, languageCode, text, actor, databaseTransaction),
			);
		}

		const lockedProject = await Project.query({ client: transaction })
			.where('id', project.id)
			.preload('languages')
			.forUpdate()
			.firstOrFail();
		const lockedSourceItem = await SourceItem.query({ client: transaction })
			.where('id', sourceItem.id)
			.andWhere('projectId', lockedProject.id)
			.andWhere('type', 'key')
			.forUpdate()
			.firstOrFail();

		if (lockedSourceItem.lifecycleState !== 'active') {
			throw new Error('Only active keys can be translated.');
		}

		if (!lockedProject.languages.some((language) => language.languageCode === languageCode)) {
			throw new Error('The selected language is not active for this project.');
		}

		if (languageCode === lockedProject.defaultLanguage) {
			throw new Error('The default language is managed as source text.');
		}

		const keyMetadata = await KeyMetadata.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.forUpdate()
			.firstOrFail();

		if (keyMetadata.characterLimit !== null && text.length > keyMetadata.characterLimit) {
			throw new Error(`The translation must be ${keyMetadata.characterLimit} characters or fewer.`);
		}

		const sourceTranslation = await Translation.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', lockedProject.defaultLanguage)
			.forUpdate()
			.first();
		const sourceVersion = sourceTranslation?.versionNumber ?? 1;

		let translation = await Translation.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', languageCode)
			.forUpdate()
			.first();

		const nextState = text.length > 0 ? 'translated' : 'untranslated';

		if (!translation) {
			translation = await Translation.create(
				{
					sourceItemId: sourceItem.id,
					languageCode,
					text,
					state: nextState,
					versionNumber: 1,
					lastSourceVersionSeen: sourceVersion,
					updatedBy: actor.id,
				},
				{ client: transaction },
			);

			await this.recordVersion(translation, null, text, null, nextState, actor, transaction);
			await this.recordEvent(
				translation,
				lockedSourceItem,
				keyMetadata.keyName,
				languageCode,
				null,
				text,
				null,
				nextState,
				actor,
				transaction,
			);

			return translation;
		}

		const previousText = translation.text;
		const previousState = translation.state;
		const sourceVersionChanged = translation.lastSourceVersionSeen !== sourceVersion;
		const changed = previousText !== text || previousState !== nextState || sourceVersionChanged;

		if (!changed) {
			return translation;
		}

		const nextVersionNumber = translation.versionNumber + 1;

		translation.text = text;
		translation.state = nextState;
		translation.versionNumber = nextVersionNumber;
		translation.lastSourceVersionSeen = sourceVersion;
		translation.reviewedBy = null;
		translation.reviewedAt = null;
		translation.approvedBy = null;
		translation.approvedAt = null;
		translation.updatedBy = actor.id;

		await translation.useTransaction(transaction).save();
		await this.recordVersion(translation, previousText, text, previousState, nextState, actor, transaction);
		await this.recordEvent(
			translation,
			lockedSourceItem,
			keyMetadata.keyName,
			languageCode,
			previousText,
			text,
			previousState,
			nextState,
			actor,
			transaction,
		);

		return translation;
	}

	private async recordVersion(
		translation: Translation,
		textBefore: string | null,
		textAfter: string,
		stateBefore: string | null,
		stateAfter: string,
		actor: User,
		transaction: TransactionClientContract,
	) {
		return TranslationVersion.create(
			{
				translationId: translation.id,
				versionNumber: translation.versionNumber,
				textBefore,
				textAfter,
				stateBefore,
				stateAfter,
				changedBy: actor.id,
				changeSource: 'manual_edit',
				reason: 'Translation updated',
			},
			{ client: transaction },
		);
	}

	private async recordEvent(
		translation: Translation,
		sourceItem: SourceItem,
		keyName: string,
		languageCode: string,
		previousText: string | null,
		newText: string,
		previousState: string | null,
		newState: string,
		actor: User,
		transaction: TransactionClientContract,
	) {
		return domainEventService.record(
			{
				projectId: sourceItem.projectId,
				actorId: actor.id,
				eventType: 'translation.updated',
				entityType: 'translation',
				entityId: translation.id,
				summary: `Translation for "${keyName}" updated in ${languageCode}`,
				metadata: { languageCode, previousText, newText, previousState, newState },
			},
			transaction,
		);
	}
}

export default new TranslationService();
