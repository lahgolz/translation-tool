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
import type { KeyPermissions } from '../policies/key_policy.ts';
import { REVIEWED_TRANSLATION_STATES } from '../types.ts';
import DomainEventService from './domain_event_service.ts';

export interface CreateKeyInput {
	keyName: string;
	namespace?: string | null;
	sourceText: string;
	description?: string | null;
	tags?: string | null;
	characterLimit?: number | null;
	context?: string | null;
}

export interface UpdateKeyInput {
	keyName: string;
	namespace?: string | null;
	sourceText?: string;
	description?: string | null;
	tags?: string | null;
	characterLimit?: number | null;
	minorChange?: boolean;
}

export interface UpdateKeyMetadataInput {
	description?: string | null;
	namespace?: string;
	tags?: string[];
	characterLimit?: number | null;
}

@inject()
export class SourceItemService {
	constructor(private domainEventService: DomainEventService) {}

	private parseTags(input?: string | null): string[] {
		if (!input) {
			return [];
		}

		return input
			.split(',')
			.map((tag) => tag.trim())
			.filter(Boolean);
	}

	async createKey(
		project: Project,
		data: CreateKeyInput,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<SourceItem> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.createKey(project, data, actor, databaseTransaction),
			);
		}

		const lockedProject = await this.lockProject(project.id, transaction);

		const namespace = data.namespace ?? '';
		const duplicate = await this.findKeyMetadata(project.id, namespace, data.keyName, transaction);

		if (duplicate) {
			throw this.duplicateKeyError(data.keyName, namespace);
		}

		const sourceItem = await SourceItem.create(
			{
				projectId: project.id,
				type: 'key',
				lifecycleState: 'active',
				context: data.context ?? null,
				createdBy: actor.id,
			},
			{ client: transaction },
		);

		await KeyMetadata.create(
			{
				sourceItemId: sourceItem.id,
				projectId: project.id,
				keyName: data.keyName,
				namespace,
				description: data.description ?? null,
				tags: this.parseTags(data.tags),
				characterLimit: data.characterLimit ?? null,
			},
			{ client: transaction },
		);

		const sourceTranslation = await Translation.create(
			{
				sourceItemId: sourceItem.id,
				languageCode: lockedProject.defaultLanguage,
				text: data.sourceText,
				state: 'translated',
				versionNumber: 1,
				lastSourceVersionSeen: 1,
			},
			{ client: transaction },
		);

		await TranslationVersion.create(
			{
				translationId: sourceTranslation.id,
				versionNumber: 1,
				textBefore: null,
				textAfter: data.sourceText,
				stateBefore: null,
				stateAfter: 'translated',
				changedBy: actor.id,
				changeSource: 'manual_edit',
				reason: 'Key created',
			},
			{ client: transaction },
		);

		await this.domainEventService.record(
			{
				projectId: project.id,
				actorId: actor.id,
				eventType: 'source_item.created',
				entityType: 'source_item',
				entityId: sourceItem.id,
				summary: `Key "${data.keyName}" created`,
				metadata: { keyName: data.keyName, namespace },
			},
			transaction,
		);

		return sourceItem;
	}

	async updateKey(
		project: Project,
		sourceItem: SourceItem,
		data: UpdateKeyInput,
		actor: User,
		permissions: Pick<KeyPermissions, 'canRename' | 'canEditMetadata'>,
	): Promise<void> {
		if (sourceItem.lifecycleState !== 'active') {
			throw new Error('Only active keys can be updated.');
		}

		const keyMetadata = sourceItem.keyMetadata;
		const currentSourceText = sourceItem.translations[0]?.text;
		const namespace = data.namespace ?? '';
		const tags = this.parseTags(data.tags);
		const description = data.description?.trim() ?? null;

		await database.transaction(async (transaction) => {
			if (permissions.canRename && data.keyName !== keyMetadata.keyName) {
				await this.renameKey(sourceItem, data.keyName, actor, transaction);
			}

			const metadataChanged =
				namespace !== keyMetadata.namespace ||
				description !== keyMetadata.description ||
				JSON.stringify(tags) !== JSON.stringify(keyMetadata.tags) ||
				(data.characterLimit ?? null) !== keyMetadata.characterLimit;

			if (permissions.canEditMetadata && metadataChanged) {
				await this.updateMetadata(
					sourceItem,
					{ namespace, description, tags, characterLimit: data.characterLimit ?? null },
					actor,
					transaction,
				);
			}

			if (permissions.canEditMetadata && data.sourceText !== undefined && data.sourceText !== currentSourceText) {
				await this.updateSourceText(
					project,
					sourceItem,
					data.sourceText,
					actor,
					{ minorChange: data.minorChange ?? false },
					transaction,
				);
			}
		});
	}

	async renameKey(
		sourceItem: SourceItem,
		newKeyName: string,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<KeyMetadata> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.renameKey(sourceItem, newKeyName, actor, databaseTransaction),
			);
		}

		await this.lockProject(sourceItem.projectId, transaction);

		const keyMetadata = await KeyMetadata.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.firstOrFail();

		if (newKeyName === keyMetadata.keyName) {
			return keyMetadata;
		}

		const duplicate = await this.findKeyMetadata(keyMetadata.projectId, keyMetadata.namespace, newKeyName, transaction);

		if (duplicate) {
			throw this.duplicateKeyError(newKeyName, keyMetadata.namespace);
		}

		const previousKeyName = keyMetadata.keyName;
		keyMetadata.keyName = newKeyName;

		await keyMetadata.useTransaction(transaction).save();

		await this.domainEventService.record(
			{
				projectId: keyMetadata.projectId,
				actorId: actor.id,
				eventType: 'key.renamed',
				entityType: 'source_item',
				entityId: sourceItem.id,
				summary: `Key renamed from "${previousKeyName}" to "${newKeyName}"`,
				metadata: { previousKeyName, newKeyName },
			},
			transaction,
		);

		return keyMetadata;
	}

	async updateSourceText(
		project: Project,
		sourceItem: SourceItem,
		newText: string,
		actor: User,
		options: { minorChange: boolean },
		transaction?: TransactionClientContract,
	): Promise<Translation> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.updateSourceText(project, sourceItem, newText, actor, options, databaseTransaction),
			);
		}

		const lockedProject = await this.lockProject(project.id, transaction);
		const lockedSourceItem = await SourceItem.query({ client: transaction })
			.where('id', sourceItem.id)
			.andWhere('projectId', lockedProject.id)
			.andWhere('type', 'key')
			.forUpdate()
			.firstOrFail();

		if (lockedSourceItem.lifecycleState !== 'active') {
			throw new Error('Only active keys can be updated.');
		}

		let sourceTranslation = await Translation.query({ client: transaction })
			.where('sourceItemId', lockedSourceItem.id)
			.andWhere('languageCode', lockedProject.defaultLanguage)
			.forUpdate()
			.first();

		const previousText = sourceTranslation?.text ?? null;
		const stateBefore = sourceTranslation?.state ?? null;
		const nextVersionNumber = sourceTranslation ? sourceTranslation.versionNumber + 1 : 1;

		if (sourceTranslation) {
			sourceTranslation.text = newText;
			sourceTranslation.state = 'translated';
			sourceTranslation.versionNumber = nextVersionNumber;
			sourceTranslation.reviewedBy = null;
			sourceTranslation.reviewedAt = null;
			sourceTranslation.approvedBy = null;
			sourceTranslation.approvedAt = null;

			await sourceTranslation.useTransaction(transaction).save();
		} else {
			sourceTranslation = await Translation.create(
				{
					sourceItemId: lockedSourceItem.id,
					languageCode: lockedProject.defaultLanguage,
					text: newText,
					state: 'translated',
					versionNumber: nextVersionNumber,
					lastSourceVersionSeen: nextVersionNumber,
					updatedBy: actor.id,
				},
				{ client: transaction },
			);
		}

		await TranslationVersion.create(
			{
				translationId: sourceTranslation.id,
				versionNumber: nextVersionNumber,
				textBefore: previousText,
				textAfter: newText,
				stateBefore,
				stateAfter: 'translated',
				changedBy: actor.id,
				changeSource: 'manual_edit',
				reason: options.minorChange ? 'Minor source text edit' : 'Source text updated',
			},
			{ client: transaction },
		);

		await this.domainEventService.record(
			{
				projectId: lockedProject.id,
				actorId: actor.id,
				eventType: 'source_item.updated',
				entityType: 'source_item',
				entityId: lockedSourceItem.id,
				summary: `Source text updated${options.minorChange ? ' (minor change)' : ''}`,
				metadata: { previousText, newText, minorChange: options.minorChange },
			},
			transaction,
		);

		if (!options.minorChange) {
			await this.flagReviewedTranslations(lockedSourceItem, lockedProject.defaultLanguage, actor, transaction);
		}

		return sourceTranslation;
	}

	async updateMetadata(
		sourceItem: SourceItem,
		data: UpdateKeyMetadataInput,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<KeyMetadata> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.updateMetadata(sourceItem, data, actor, databaseTransaction),
			);
		}

		const keyMetadata = await KeyMetadata.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.forUpdate()
			.firstOrFail();

		if (data.namespace !== undefined && data.namespace !== keyMetadata.namespace) {
			await this.lockProject(sourceItem.projectId, transaction);

			const duplicate = await this.findKeyMetadata(
				keyMetadata.projectId,
				data.namespace,
				keyMetadata.keyName,
				transaction,
			);

			if (duplicate) {
				throw this.duplicateKeyError(keyMetadata.keyName, data.namespace);
			}

			keyMetadata.namespace = data.namespace;
		}

		if (data.description !== undefined) {
			keyMetadata.description = data.description;
		}

		if (data.tags) {
			keyMetadata.tags = data.tags;
		}

		if (data.characterLimit !== undefined) {
			keyMetadata.characterLimit = data.characterLimit;
		}

		await keyMetadata.useTransaction(transaction).save();

		await this.domainEventService.record(
			{
				projectId: keyMetadata.projectId,
				actorId: actor.id,
				eventType: 'source_item.updated',
				entityType: 'source_item',
				entityId: sourceItem.id,
				summary: 'Key metadata updated',
				metadata: { ...data },
			},
			transaction,
		);

		return keyMetadata;
	}

	async archiveKey(
		sourceItem: SourceItem,
		reason: string,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<SourceItem> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.archiveKey(sourceItem, reason, actor, databaseTransaction),
			);
		}

		const item = await SourceItem.query({ client: transaction }).where('id', sourceItem.id).forUpdate().firstOrFail();
		item.lifecycleState = 'archived';

		await item.useTransaction(transaction).save();

		const keyMetadata = await KeyMetadata.query({ client: transaction }).where('sourceItemId', item.id).firstOrFail();
		keyMetadata.archivedAt = DateTime.now();
		keyMetadata.archivedBy = actor.id;
		keyMetadata.archiveReason = reason;

		await keyMetadata.useTransaction(transaction).save();

		await this.domainEventService.record(
			{
				projectId: item.projectId,
				actorId: actor.id,
				eventType: 'source_item.archived',
				entityType: 'source_item',
				entityId: item.id,
				summary: `Key "${keyMetadata.keyName}" archived`,
				metadata: { reason },
			},
			transaction,
		);

		return item;
	}

	async trashKey(sourceItem: SourceItem, actor: User, transaction?: TransactionClientContract): Promise<SourceItem> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) => this.trashKey(sourceItem, actor, databaseTransaction));
		}

		const item = await SourceItem.query({ client: transaction }).where('id', sourceItem.id).forUpdate().firstOrFail();
		item.lifecycleState = 'trashed';

		await item.useTransaction(transaction).save();

		await this.domainEventService.record(
			{
				projectId: item.projectId,
				actorId: actor.id,
				eventType: 'source_item.trashed',
				entityType: 'source_item',
				entityId: item.id,
				summary: 'Key moved to trash',
				metadata: {},
			},
			transaction,
		);

		return item;
	}

	async restore(sourceItem: SourceItem, actor: User, transaction?: TransactionClientContract): Promise<SourceItem> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) => this.restore(sourceItem, actor, databaseTransaction));
		}

		const item = await SourceItem.query({ client: transaction }).where('id', sourceItem.id).forUpdate().firstOrFail();
		const restoredFrom = item.lifecycleState;

		item.lifecycleState = 'active';

		await item.useTransaction(transaction).save();

		await this.domainEventService.record(
			{
				projectId: item.projectId,
				actorId: actor.id,
				eventType: 'source_item.restored',
				entityType: 'source_item',
				entityId: item.id,
				summary: `Key restored from ${restoredFrom}`,
				metadata: { restoredFrom },
			},
			transaction,
		);

		return item;
	}

	private duplicateKeyError(keyName: string, namespace: string) {
		return new Error(`Key "${keyName}" already exists in namespace "${namespace || '(none)'}" for this project.`);
	}

	private async flagReviewedTranslations(
		sourceItem: SourceItem,
		excludeLanguageCode: string,
		actor: User,
		transaction: TransactionClientContract,
	) {
		const affected = await Translation.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.andWhereNot('languageCode', excludeLanguageCode)
			.whereIn('state', REVIEWED_TRANSLATION_STATES);
		const keyMetadata = affected.length
			? await KeyMetadata.query({ client: transaction }).where('sourceItemId', sourceItem.id).firstOrFail()
			: null;

		for (const translation of affected) {
			const stateBefore = translation.state;
			const nextVersionNumber = translation.versionNumber + 1;

			translation.state = 'outdated';
			translation.versionNumber = nextVersionNumber;
			translation.updatedBy = actor.id;

			await translation.useTransaction(transaction).save();

			await TranslationVersion.create(
				{
					translationId: translation.id,
					versionNumber: nextVersionNumber,
					textBefore: translation.text,
					textAfter: translation.text,
					stateBefore,
					stateAfter: 'outdated',
					changedBy: actor.id,
					changeSource: 'source_change',
					reason: 'Source text changed',
				},
				{ client: transaction },
			);

			await this.domainEventService.record(
				{
					projectId: sourceItem.projectId,
					actorId: actor.id,
					eventType: 'translation.outdated',
					entityType: 'translation',
					entityId: translation.id,
					summary: `Translation for "${keyMetadata?.keyName ?? 'key'}" became outdated in ${translation.languageCode}`,
					metadata: { languageCode: translation.languageCode, previousState: stateBefore, newState: 'outdated' },
				},
				transaction,
			);
		}
	}

	private async findKeyMetadata(
		projectId: number,
		namespace: string,
		keyName: string,
		transaction: TransactionClientContract,
	) {
		return KeyMetadata.query({ client: transaction })
			.where('projectId', projectId)
			.andWhere('namespace', namespace)
			.andWhere('keyName', keyName)
			.first();
	}

	private async lockProject(projectId: number, transaction: TransactionClientContract) {
		return Project.query({ client: transaction }).where('id', projectId).forUpdate().firstOrFail();
	}
}

export default SourceItemService;
