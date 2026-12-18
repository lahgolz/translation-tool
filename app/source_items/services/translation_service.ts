import { inject } from '@adonisjs/core';
import { DateTime } from 'luxon';

import type Project from '#projects/models/project';
import User from '#users/models/user';

import { EditorRejection } from '../lib/editor_rejection.ts';
import { type ProjectWriteClient, withProjectWrite } from '../lib/project_write.ts';
import { canEditSourceItem } from '../lib/source_item_lifecycle.ts';
import { sourceTextRevision, sourceTextRevisions } from '../lib/source_text_revision.ts';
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

	async update({
		project,
		sourceItem,
		languageCode,
		text,
		actor,
		client,
		options = {},
	}: {
		project: Project;
		sourceItem: SourceItem;
		languageCode: string;
		text: string;
		actor: User;
		client?: ProjectWriteClient;
		options?: ImportAttribution & { confirmUnchanged?: boolean };
	}): Promise<Translation> {
		const [translation] = await this.updateMany({
			project,
			inputs: [{ sourceItemId: sourceItem.id, languageCode, text, confirmUnchanged: options.confirmUnchanged }],
			actor,
			client,
			attribution: options,
		});

		return translation;
	}

	async updateMany({
		project,
		inputs,
		actor,
		client,
		attribution = {},
	}: {
		project: Project;
		inputs: { sourceItemId: number; languageCode: string; text: string; confirmUnchanged?: boolean }[];
		actor: User;
		client?: ProjectWriteClient;
		attribution?: ImportAttribution;
	}): Promise<Translation[]> {
		if (inputs.length === 0) {
			return [];
		}

		requireDistinctTranslations(
			inputs.map(({ sourceItemId, languageCode }) => translationIdentity(sourceItemId, languageCode)),
		);

		return withProjectWrite(
			project,
			async ({ project: lockedProject, transaction }) => {
				const results: Translation[] = [];
				const updateReason = attribution.importEventId ? 'Translation imported' : 'Translation updated';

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

					const sources = translations
						.values()
						.filter(({ languageCode }) => languageCode === lockedProject.defaultLanguage)
						.toArray();
					const sourceRevisions = await sourceTextRevisions(sources, transaction);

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
						const source = translations.get(translationIdentity(item.id, lockedProject.defaultLanguage));
						const hasSameText = current?.text === input.text;
						const confirmsOutdated =
							input.confirmUnchanged && hasSameText && current.state === 'outdated' && input.text.length > 0;

						if (hasSameText && !confirmsOutdated) {
							return [];
						}

						const state = input.text.length > 0 ? 'translated' : 'untranslated';

						return {
							sourceItemId: item.id,
							languageCode: input.languageCode,
							current,
							text: input.text,
							state,
							details: {
								...CLEARED_REVIEW,
								lastSourceLanguageSeen: lockedProject.defaultLanguage,
								lastSourceVersionSeen: source ? (sourceRevisions.get(source.id) ?? 1) : 0,
							},
							changeSource: attribution.importEventId ? 'import' : 'manual_edit',
							reason: confirmsOutdated ? 'Unchanged translation confirmed' : updateReason,
							event: {
								eventType: 'translation.updated',
								entityType: 'translation',
								summary: `Translation for "${item.keyMetadata.keyName}" updated in ${input.languageCode}`,
								includeTextChange: true,
								includeStateChange: true,
								metadata: { languageCode: input.languageCode },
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
			},
			client,
		);
	}

	async reviewDecision({
		project,
		sourceItem,
		languageCode,
		decision,
		actor,
		reason,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		languageCode: string;
		decision: ReviewDecision;
		actor: User;
		reason?: string;
		client?: ProjectWriteClient;
	}) {
		return this.transition({ project, sourceItem, languageCode, transition: decision, actor, reason, client });
	}

	async review({
		project,
		sourceItem,
		languageCode,
		actor,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		languageCode: string;
		actor: User;
		client?: ProjectWriteClient;
	}) {
		return this.transition({
			project,
			sourceItem,
			languageCode,
			transition: 'review',
			actor,
			reason: undefined,
			client,
		});
	}

	async approve({
		project,
		sourceItem,
		languageCode,
		actor,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		languageCode: string;
		actor: User;
		client?: ProjectWriteClient;
	}) {
		return this.transition({
			project,
			sourceItem,
			languageCode,
			transition: 'approve',
			actor,
			reason: undefined,
			client,
		});
	}

	async requestChanges({
		project,
		sourceItem,
		languageCode,
		actor,
		reason,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		languageCode: string;
		actor: User;
		reason?: string;
		client?: ProjectWriteClient;
	}) {
		return this.transition({ project, sourceItem, languageCode, transition: 'request_changes', actor, reason, client });
	}

	private async transition({
		project,
		sourceItem,
		languageCode,
		transition,
		actor,
		reason,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		languageCode: string;
		transition: ReviewDecision;
		actor: User;
		reason: string | undefined;
		client?: ProjectWriteClient;
	}): Promise<Translation> {
		return withProjectWrite(
			project,
			async ({ project: lockedProject, transaction }) => {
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
					...(!isSource && {
						lastSourceLanguageSeen: lockedProject.defaultLanguage,
						lastSourceVersionSeen: await sourceTextRevision(sourceTranslation, transaction),
					}),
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
								includeStateChange: true,
								metadata: { languageCode, reason: reason ?? null },
							},
						},
					],
					{ projectId: lockedProject.id, actorId: actor.id, transaction },
				);

				return updated;
			},
			client,
		);
	}
}

export default TranslationService;
