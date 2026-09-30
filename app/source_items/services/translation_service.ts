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
import type { ChangeSource, TranslationState } from '../types.ts';
import DomainEventService from './domain_event_service.ts';

export type ReviewDecision = 'review' | 'approve' | 'request_changes';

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
		return this.domainEventService.record(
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

export default TranslationService;
