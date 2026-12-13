import { inject } from '@adonisjs/core';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import Project from '#projects/models/project';
import User from '#users/models/user';

import { EditorRejection } from '../lib/editor_rejection.ts';
import { assertEditorSource } from '../lib/editor_source.ts';
import { canEditSourceItem } from '../lib/source_item_lifecycle.ts';
import { canApplyReviewDecision, REVIEW_TRANSITIONS, type ReviewDecision } from '../lib/translation_review.ts';
import type { ImportAttribution } from '../lib/types.ts';
import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import {
	CLEARED_REVIEW,
	requireDistinctTranslations,
	type TranslationChange,
	TranslationChanges,
	translationIdentity,
} from './translation_changes.ts';

const BATCH_SIZE = 200;

@inject()
export class TranslationService {
	constructor(private translationChanges: TranslationChanges) {}

	async update(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		text: string,
		actor: User,
		// oxlint-disable-next-line unicorn-js/prefer-options-parameter -- Preserve the positional transaction argument.
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<Translation> {
		const [translation] = await this.updateMany(
			project,
			[{ sourceItemId: sourceItem.id, languageCode, text }],
			actor,
			transaction,
			attribution,
		);

		return translation;
	}

	async updateMany(
		project: Project,
		inputs: { sourceItemId: number; languageCode: string; text: string }[],
		actor: User,
		// oxlint-disable-next-line unicorn-js/prefer-options-parameter -- Preserve the positional transaction argument.
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<Translation[]> {
		if (inputs.length === 0) {
			return [];
		}

		requireDistinctTranslations(
			inputs.map(({ sourceItemId, languageCode }) => translationIdentity(sourceItemId, languageCode)),
		);

		if (!transaction) {
			return database.transaction(async (trx) => this.updateMany(project, inputs, actor, trx, attribution));
		}

		const lockedProject = await Project.query({ client: transaction })
			.where('id', project.id)
			.preload('languages')
			.forUpdate()
			.firstOrFail();

		assertEditorSource(lockedProject.defaultLanguage, project.defaultLanguage);

		const results: Translation[] = [];

		for (let index = 0; index < inputs.length; index += BATCH_SIZE) {
			const batch = inputs.slice(index, index + BATCH_SIZE);
			const items = await SourceItem.query({ client: transaction })
				.where('projectId', project.id)
				.where('type', 'key')
				.whereIn(
					'id',
					batch.map((input) => input.sourceItemId),
				)
				.orderBy('id')
				.forUpdate()
				.preload('keyMetadata', (query) => query.forUpdate())
				.preload('translations', (query) => query.orderBy('id').forUpdate());
			const byId = new Map(items.map((item) => [item.id, item]));
			const translations = new Map(
				items.flatMap((item) =>
					item.translations.map(
						(translation) => [translationIdentity(item.id, translation.languageCode), translation] as const,
					),
				),
			);
			const translationFor = (sourceItemId: number, language: string) => {
				const translation = translations.get(translationIdentity(sourceItemId, language));

				if (!translation) {
					throw new Error('The written translation was not found.');
				}

				return translation;
			};

			const changes = batch.flatMap<TranslationChange>((input) => {
				const item = byId.get(input.sourceItemId);

				if (!item || !canEditSourceItem(item.lifecycleState)) {
					throw new EditorRejection('Only active keys can be translated.');
				}

				if (lockedProject.languages.every((language) => language.languageCode !== input.languageCode)) {
					throw new EditorRejection('The selected language is not active for this project.');
				}

				if (input.languageCode === lockedProject.defaultLanguage) {
					throw new EditorRejection('The default language is managed as source text.');
				}

				const current = translations.get(translationIdentity(item.id, input.languageCode));
				const sourceVersion =
					translations.get(translationIdentity(item.id, lockedProject.defaultLanguage))?.versionNumber ?? 1;
				const state = input.text.length > 0 ? 'translated' : 'untranslated';

				if (
					current &&
					current.text === input.text &&
					current.state === state &&
					current.lastSourceVersionSeen === sourceVersion
				) {
					return [];
				}

				return {
					sourceItemId: item.id,
					languageCode: input.languageCode,
					current,
					text: input.text,
					state,
					details: { ...CLEARED_REVIEW, lastSourceVersionSeen: sourceVersion },
					changeSource: attribution.importEventId ? 'import' : 'manual_edit',
					reason: attribution.importEventId ? 'Translation imported' : 'Translation updated',
					event: {
						eventType: 'translation.updated',
						entityType: 'translation',
						summary: `Translation for "${item.keyMetadata.keyName}" updated in ${input.languageCode}`,
						metadata: {
							languageCode: input.languageCode,
							previousText: current?.text ?? null,
							newText: input.text,
							previousState: current?.state ?? null,
							newState: state,
						},
					},
				};
			});

			const updated = await this.translationChanges.write(changes, {
				projectId: project.id,
				actorId: actor.id,
				transaction,
				...attribution,
			});

			for (const translation of updated) {
				translations.set(translationIdentity(translation.sourceItemId, translation.languageCode), translation);
			}

			results.push(...batch.map((input) => translationFor(input.sourceItemId, input.languageCode)));
		}

		return results;
	}

	async reviewDecision(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		decision: ReviewDecision,
		actor: User,
		reason?: string,
		transaction?: TransactionClientContract,
	) {
		return this.transition(project, sourceItem, languageCode, decision, actor, reason, transaction);
	}

	async review(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		actor: User,
		transaction?: TransactionClientContract,
	) {
		return this.transition(project, sourceItem, languageCode, 'review', actor, undefined, transaction);
	}

	async approve(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		actor: User,
		transaction?: TransactionClientContract,
	) {
		return this.transition(project, sourceItem, languageCode, 'approve', actor, undefined, transaction);
	}

	async requestChanges(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		actor: User,
		reason?: string,
		transaction?: TransactionClientContract,
	) {
		return this.transition(project, sourceItem, languageCode, 'request_changes', actor, reason, transaction);
	}

	private async transition(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		transition: ReviewDecision,
		actor: User,
		reason: string | undefined,
		transaction?: TransactionClientContract,
	): Promise<Translation> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.transition(project, sourceItem, languageCode, transition, actor, reason, databaseTransaction),
			);
		}

		const lockedProject = await Project.query({ client: transaction })
			.where('id', project.id)
			.preload('languages')
			.forUpdate()
			.firstOrFail();

		assertEditorSource(lockedProject.defaultLanguage, project.defaultLanguage);

		const lockedSourceItem = await SourceItem.query({ client: transaction })
			.where('id', sourceItem.id)
			.andWhere('projectId', lockedProject.id)
			.andWhere('type', 'key')
			.forUpdate()
			.firstOrFail();

		if (!canEditSourceItem(lockedSourceItem.lifecycleState)) {
			throw new EditorRejection('Only active keys can be reviewed.');
		}

		if (lockedProject.languages.every((language) => language.languageCode !== languageCode)) {
			throw new EditorRejection('The selected language is not active for this project.');
		}

		const isSource = languageCode === lockedProject.defaultLanguage;
		const subject = isSource ? 'source text' : 'translation';
		const keyMetadata = await KeyMetadata.query({ client: transaction })
			.where('sourceItemId', lockedSourceItem.id)
			.firstOrFail();
		const translations = await Translation.query({ client: transaction })
			.where('sourceItemId', lockedSourceItem.id)
			.whereIn('languageCode', [lockedProject.defaultLanguage, languageCode])
			.orderBy('id')
			.forUpdate();
		const translation = translations.find((item) => item.languageCode === languageCode);

		if (!translation?.text) {
			throw new EditorRejection('Only translations with text can be reviewed.');
		}

		const currentState = translation.state;
		const { to: nextState, label, reason: defaultReason, eventType } = REVIEW_TRANSITIONS[transition];

		if (!canApplyReviewDecision(translation, transition)) {
			throw new EditorRejection(`Cannot ${label} a ${subject} in the ${currentState} state.`);
		}

		const sourceTranslation = translations.find((item) => item.languageCode === lockedProject.defaultLanguage);
		const now = DateTime.now();
		const reviewDetails = {
			review: { ...CLEARED_REVIEW, reviewedBy: actor.id, reviewedAt: now },
			approve: { approvedBy: actor.id, approvedAt: now },
			request_changes: CLEARED_REVIEW,
		}[transition];
		const details = {
			...reviewDetails,
			...(!isSource && { lastSourceVersionSeen: sourceTranslation?.versionNumber ?? 1 }),
		};

		const [updated] = await this.translationChanges.write(
			[
				{
					sourceItemId: lockedSourceItem.id,
					languageCode,
					current: translation,
					text: translation.text,
					state: nextState,
					details,
					changeSource: 'review',
					reason: reason ?? defaultReason,
					event: {
						eventType,
						entityType: 'translation',
						summary: isSource
							? `Source text for "${keyMetadata.keyName}" ${label}`
							: `Translation for "${keyMetadata.keyName}" ${label} in ${languageCode}`,
						metadata: { languageCode, previousState: currentState, newState: nextState, reason: reason ?? null },
					},
				},
			],
			{ projectId: lockedProject.id, actorId: actor.id, transaction },
		);

		return updated;
	}
}

export default TranslationService;
