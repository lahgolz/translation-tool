import { inject } from '@adonisjs/core';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import Project from '#projects/models/project';
import User from '#users/models/user';

import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import TranslationVersion from '../models/translation_version.ts';
import type { ChangeSource, ImportAttribution, TranslationState } from '../types.ts';
import DomainEventService from './domain_event_service.ts';

export type ReviewDecision = 'review' | 'approve' | 'request_changes';

function translationIdentity(sourceItemId: number, language: string) {
	return JSON.stringify([sourceItemId, language]);
}

@inject()
export class TranslationService {
	constructor(private domainEventService: DomainEventService) {}

	async update(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		text: string,
		actor: User,
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<Translation> {
		return (
			await this.updateMany(
				project,
				[{ sourceItemId: sourceItem.id, languageCode, text }],
				actor,
				transaction,
				attribution,
			)
		)[0];
	}

	async updateMany(
		project: Project,
		inputs: { sourceItemId: number; languageCode: string; text: string }[],
		actor: User,
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<Translation[]> {
		if (inputs.length === 0) {
			return [];
		}

		if (!transaction) {
			return database.transaction(async (trx) => this.updateMany(project, inputs, actor, trx, attribution));
		}

		const lockedProject = await Project.query({ client: transaction })
			.where('id', project.id)
			.preload('languages')
			.forUpdate()
			.firstOrFail();
		const results: Translation[] = [];

		for (let index = 0; index < inputs.length; index += 200) {
			const batch = inputs.slice(index, index + 200);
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

			const changes = batch.flatMap((input) => {
				const item = byId.get(input.sourceItemId);

				if (item?.lifecycleState !== 'active') {
					throw new Error('Only active keys can be translated.');
				}

				if (!lockedProject.languages.some((language) => language.languageCode === input.languageCode)) {
					throw new Error('The selected language is not active for this project.');
				}

				if (input.languageCode === lockedProject.defaultLanguage) {
					throw new Error('The default language is managed as source text.');
				}

				const translation = translations.get(translationIdentity(item.id, input.languageCode));
				const sourceVersion =
					translations.get(translationIdentity(item.id, lockedProject.defaultLanguage))?.versionNumber ?? 1;
				const nextState = input.text.length > 0 ? 'translated' : 'untranslated';

				if (
					translation &&
					translation.text === input.text &&
					translation.state === nextState &&
					translation.lastSourceVersionSeen === sourceVersion
				) {
					return [];
				}

				return [
					{
						input,
						item,
						translation,
						sourceVersion,
						nextState,
						previousText: translation?.text ?? null,
						previousState: translation?.state ?? null,
					},
				];
			});

			for (const change of changes) {
				if (!change.translation) {
					continue;
				}

				change.translation.merge({
					text: change.input.text,
					state: change.nextState,
					versionNumber: change.translation.versionNumber + 1,
					lastSourceVersionSeen: change.sourceVersion,
					reviewedBy: null,
					reviewedAt: null,
					approvedBy: null,
					approvedAt: null,
					updatedBy: actor.id,
				});

				await change.translation.useTransaction(transaction).save();
			}

			const missing = changes.filter((change) => !change.translation);

			if (missing.length > 0) {
				const createdAt = DateTime.now().toSQL({ includeOffset: false });

				await transaction.table('translations').multiInsert(
					missing.map((change) => ({
						source_item_id: change.item.id,
						language_code: change.input.languageCode,
						text: change.input.text,
						state: change.nextState,
						version_number: 1,
						last_source_version_seen: change.sourceVersion,
						updated_by: actor.id,
						created_at: createdAt,
						updated_at: createdAt,
					})),
				);

				const inserted = await Translation.query({ client: transaction })
					.whereIn(
						'sourceItemId',
						missing.map((change) => change.item.id),
					)
					.whereIn(
						'languageCode',
						missing.map((change) => change.input.languageCode),
					);

				for (const translation of inserted) {
					translations.set(translationIdentity(translation.sourceItemId, translation.languageCode), translation);
				}
			}

			await TranslationVersion.recordMany(
				changes.map((change) => {
					const translation = translationFor(change.item.id, change.input.languageCode);

					return {
						translationId: translation.id,
						versionNumber: translation.versionNumber,
						textBefore: change.previousText,
						textAfter: change.input.text,
						stateBefore: change.previousState,
						stateAfter: change.nextState,
						changedBy: actor.id,
						changeSource: attribution.importEventId ? 'import' : 'manual_edit',
						reason: attribution.importEventId ? 'Translation imported' : 'Translation updated',
						importEventId: attribution.importEventId ?? null,
					};
				}),
				transaction,
			);
			await this.domainEventService.recordMany(
				changes.map((change) => ({
					projectId: project.id,
					actorId: actor.id,
					eventType: 'translation.updated',
					entityType: 'translation',
					entityId: translationFor(change.item.id, change.input.languageCode).id,
					summary: `Translation for "${change.item.keyMetadata.keyName}" updated in ${change.input.languageCode}`,
					metadata: {
						languageCode: change.input.languageCode,
						previousText: change.previousText,
						newText: change.input.text,
						previousState: change.previousState,
						newState: change.nextState,
					},
				})),
				transaction,
			);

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
	) {
		switch (decision) {
			case 'review':
				return this.review(project, sourceItem, languageCode, actor);
			case 'approve':
				return this.approve(project, sourceItem, languageCode, actor);
			case 'request_changes':
				return this.requestChanges(project, sourceItem, languageCode, actor, reason);
			default:
				throw new Error(`Invalid review decision: ${decision as string}`);
		}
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
		const lockedSourceItem = await SourceItem.query({ client: transaction })
			.where('id', sourceItem.id)
			.andWhere('projectId', lockedProject.id)
			.andWhere('type', 'key')
			.forUpdate()
			.firstOrFail();

		if (lockedSourceItem.lifecycleState !== 'active') {
			throw new Error('Only active keys can be reviewed.');
		}

		if (!lockedProject.languages.some((language) => language.languageCode === languageCode)) {
			throw new Error('The selected language is not active for this project.');
		}

		const isSource = languageCode === lockedProject.defaultLanguage;
		const subject = isSource ? 'source text' : 'translation';
		const keyMetadata = await KeyMetadata.query({ client: transaction })
			.where('sourceItemId', lockedSourceItem.id)
			.firstOrFail();
		const sourceTranslation = await Translation.query({ client: transaction })
			.where('sourceItemId', lockedSourceItem.id)
			.andWhere('languageCode', lockedProject.defaultLanguage)
			.forUpdate()
			.first();
		const translation = await Translation.query({ client: transaction })
			.where('sourceItemId', lockedSourceItem.id)
			.andWhere('languageCode', languageCode)
			.forUpdate()
			.first();

		if (!translation || translation.text.length === 0) {
			throw new Error('Only translations with text can be reviewed.');
		}

		const currentState = translation.state as TranslationState;
		const allowedStates: Record<ReviewDecision, TranslationState[]> = {
			review: ['translated'],
			approve: ['reviewed'],
			request_changes: ['reviewed'],
		};

		if (!allowedStates[transition].includes(currentState)) {
			throw new Error(`Cannot ${this.transitionLabel(transition)} a ${subject} in the ${currentState} state.`);
		}

		const nextState: TranslationState =
			transition === 'review' ? 'reviewed' : transition === 'approve' ? 'approved' : 'translated';
		const previousState = translation.state;
		const nextVersionNumber = translation.versionNumber + 1;

		translation.state = nextState;
		translation.versionNumber = nextVersionNumber;
		translation.updatedBy = actor.id;

		if (!isSource) {
			translation.lastSourceVersionSeen = sourceTranslation?.versionNumber ?? 1;
		}

		if (transition === 'review') {
			translation.reviewedBy = actor.id;
			translation.reviewedAt = DateTime.now();
			translation.approvedBy = null;
			translation.approvedAt = null;
		} else if (transition === 'approve') {
			translation.approvedBy = actor.id;
			translation.approvedAt = DateTime.now();
		} else {
			translation.reviewedBy = null;
			translation.reviewedAt = null;
			translation.approvedBy = null;
			translation.approvedAt = null;
		}

		await translation.useTransaction(transaction).save();
		await this.recordVersion(
			translation,
			translation.text,
			translation.text,
			previousState,
			nextState,
			actor,
			transaction,
			'review',
			reason ?? this.defaultTransitionReason(transition),
		);
		await this.domainEventService.record(
			{
				projectId: lockedSourceItem.projectId,
				actorId: actor.id,
				eventType: this.transitionEventType(transition),
				entityType: 'translation',
				entityId: translation.id,
				summary: isSource
					? `Source text for "${keyMetadata.keyName}" ${this.transitionLabel(transition)}`
					: `Translation for "${keyMetadata.keyName}" ${this.transitionLabel(transition)} in ${languageCode}`,
				metadata: {
					languageCode,
					previousState,
					newState: nextState,
					reason: reason ?? null,
				},
			},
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
		changeSource: ChangeSource = 'manual_edit',
		reason = 'Translation updated',
		importEventId: number | null = null,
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
				changeSource,
				reason,
				importEventId,
			},
			{ client: transaction },
		);
	}

	private transitionLabel(transition: ReviewDecision) {
		return transition === 'request_changes' ? 'request changes for' : transition === 'approve' ? 'approve' : 'review';
	}

	private defaultTransitionReason(transition: ReviewDecision) {
		return transition === 'request_changes'
			? 'Changes requested'
			: transition === 'approve'
				? 'Translation approved'
				: 'Translation reviewed';
	}

	private transitionEventType(transition: ReviewDecision) {
		return transition === 'request_changes'
			? 'translation.updated'
			: transition === 'approve'
				? 'translation.approved'
				: 'translation.reviewed';
	}
}

export default TranslationService;
