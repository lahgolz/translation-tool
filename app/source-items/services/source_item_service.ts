import { inject } from '@adonisjs/core';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import Project from '#projects/models/project';
import User from '#users/models/user';

import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import TranslationVersion, { type TranslationVersionInput } from '../models/translation_version.ts';
import type { KeyPermissions } from '../policies/key_policy.ts';
import { type ImportAttribution, REVIEWED_TRANSLATION_STATES, type TranslationState } from '../types.ts';
import { DomainEventService, type RecordDomainEventInput } from './domain_event_service.ts';

const BATCH_SIZE = 200;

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

	async createKey(
		project: Project,
		data: CreateKeyInput,
		actor: User,
		// oxlint-disable-next-line unicorn-js/prefer-options-parameter -- Preserve the positional transaction argument.
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<SourceItem> {
		const [item] = await this.createKeys(project, [data], actor, transaction, attribution);

		return item;
	}

	async createKeys(
		project: Project,
		inputs: CreateKeyInput[],
		actor: User,
		// oxlint-disable-next-line unicorn-js/prefer-options-parameter -- Preserve the positional transaction argument.
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<SourceItem[]> {
		if (inputs.length === 0) {
			return [];
		}

		if (!transaction) {
			return database.transaction(async (trx) => this.createKeys(project, inputs, actor, trx, attribution));
		}

		const lockedProject = await this.lockProject(project.id, transaction);
		const created: SourceItem[] = [];
		const createdAt = DateTime.now().toSQL({ includeOffset: false });

		for (let index = 0; index < inputs.length; index += BATCH_SIZE) {
			const batch = inputs.slice(index, index + BATCH_SIZE);
			const existing = await KeyMetadata.query({ client: transaction })
				.where('projectId', project.id)
				.whereIn(
					'namespace',
					batch.map((data) => data.namespace ?? ''),
				)
				.whereIn(
					'keyName',
					batch.map((data) => data.keyName),
				);
			const identities = new Set(existing.map((key) => JSON.stringify([key.namespace, key.keyName])));
			const items: SourceItem[] = [];

			for (const data of batch) {
				const identity = JSON.stringify([data.namespace ?? '', data.keyName]);

				if (identities.has(identity)) {
					throw this.duplicateKeyError(data.keyName, data.namespace ?? '');
				}

				identities.add(identity);
				items.push(
					await SourceItem.create(
						{
							projectId: project.id,
							type: 'key',
							lifecycleState: 'active',
							context: data.context ?? null,
							createdBy: actor.id,
						},
						{ client: transaction },
					),
				);
			}

			await transaction.table('key_metadata').multiInsert(
				batch.map((data, offset) => ({
					source_item_id: items[offset].id,
					project_id: project.id,
					key_name: data.keyName,
					namespace: data.namespace ?? '',
					description: data.description ?? null,
					tags: JSON.stringify(this.parseTags(data.tags)),
					character_limit: data.characterLimit ?? null,
					created_at: createdAt,
					updated_at: createdAt,
				})),
			);

			await transaction.table('translations').multiInsert(
				batch.map((data, offset) => ({
					source_item_id: items[offset].id,
					language_code: lockedProject.defaultLanguage,
					text: data.sourceText,
					state: data.sourceText.length > 0 ? 'translated' : 'untranslated',
					version_number: 1,
					last_source_version_seen: 1,
					created_at: createdAt,
					updated_at: createdAt,
				})),
			);

			const translations = await Translation.query({ client: transaction })
				.whereIn(
					'sourceItemId',
					items.map((item) => item.id),
				)
				.where('languageCode', lockedProject.defaultLanguage);

			await TranslationVersion.recordMany(
				translations.map((translation) => ({
					translationId: translation.id,
					versionNumber: 1,
					textBefore: null,
					textAfter: translation.text,
					stateBefore: null,
					stateAfter: translation.state,
					changedBy: actor.id,
					changeSource: attribution.importEventId ? 'import' : 'manual_edit',
					reason: 'Key created',
					importEventId: attribution.importEventId ?? null,
				})),
				transaction,
			);
			await this.domainEventService.recordMany(
				batch.map((data, offset) => ({
					projectId: project.id,
					actorId: actor.id,
					eventType: 'source_item.created',
					entityType: 'source_item',
					entityId: items[offset].id,
					summary: `Key "${data.keyName}" created`,
					metadata: { keyName: data.keyName, namespace: data.namespace ?? '' },
				})),
				transaction,
			);
			created.push(...items);
		}

		return created;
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

			const isMetadataChanged =
				namespace !== keyMetadata.namespace ||
				description !== keyMetadata.description ||
				JSON.stringify(tags) !== JSON.stringify(keyMetadata.tags) ||
				(data.characterLimit ?? null) !== keyMetadata.characterLimit;

			if (isMetadataChanged && permissions.canEditMetadata) {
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
		options: { minorChange: boolean } & ImportAttribution,
		transaction?: TransactionClientContract,
	): Promise<Translation> {
		const [translation] = await this.updateSourceTexts(
			project,
			[{ sourceItemId: sourceItem.id, text: newText, minorChange: options.minorChange }],
			actor,
			transaction,
			options,
		);

		return translation;
	}

	async updateSourceTexts(
		project: Project,
		inputs: { sourceItemId: number; text: string; minorChange: boolean }[],
		actor: User,
		// oxlint-disable-next-line unicorn-js/prefer-options-parameter -- Preserve the positional transaction argument.
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<Translation[]> {
		if (inputs.length === 0) {
			return [];
		}

		if (!transaction) {
			return database.transaction(async (trx) => this.updateSourceTexts(project, inputs, actor, trx, attribution));
		}

		const lockedProject = await this.lockProject(project.id, transaction);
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
				.preload('keyMetadata')
				.preload('translations', (query) => query.orderBy('id').forUpdate());
			const byId = new Map(items.map((item) => [item.id, item]));
			const versions: TranslationVersionInput[] = [];
			const events: RecordDomainEventInput[] = [];

			for (const input of batch) {
				const item = byId.get(input.sourceItemId);

				if (item?.lifecycleState !== 'active') {
					throw new Error('Only active keys can be updated.');
				}

				const change = await this.applySourceText(lockedProject, item, input, actor, transaction, attribution);

				results.push(change.source);
				versions.push(...change.versions);
				events.push(...change.events);
			}

			await TranslationVersion.recordMany(versions, transaction);
			await this.domainEventService.recordMany(events, transaction);
		}

		return results;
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

		await this.lockProject(sourceItem.projectId, transaction);

		const keyMetadata = await KeyMetadata.query({ client: transaction })
			.where('sourceItemId', sourceItem.id)
			.forUpdate()
			.firstOrFail();

		if (data.namespace !== undefined && data.namespace !== keyMetadata.namespace) {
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

	private parseTags(input?: string | null): string[] {
		if (!input) {
			return [];
		}

		return input
			.split(',')
			.map((tag) => tag.trim())
			.filter(Boolean);
	}

	private duplicateKeyError(keyName: string, namespace: string) {
		return new Error(`Key "${keyName}" already exists in namespace "${namespace || '(none)'}" for this project.`);
	}

	private async applySourceText(
		project: Project,
		item: SourceItem,
		input: { text: string; minorChange: boolean },
		actor: User,
		transaction: TransactionClientContract,
		attribution: ImportAttribution,
	) {
		let source = item.translations.find((translation) => translation.languageCode === project.defaultLanguage);
		const previousText = source?.text ?? null;
		const stateBefore = source?.state ?? null;
		const stateAfter = input.text.length > 0 ? 'translated' : 'untranslated';
		const nextVersion = source ? source.versionNumber + 1 : 1;

		if (source) {
			source.merge({
				text: input.text,
				state: stateAfter,
				versionNumber: nextVersion,
				reviewedBy: null,
				reviewedAt: null,
				approvedBy: null,
				approvedAt: null,
			});

			await source.useTransaction(transaction).save();
		} else {
			source = await Translation.create(
				{
					sourceItemId: item.id,
					languageCode: project.defaultLanguage,
					text: input.text,
					state: stateAfter,
					versionNumber: nextVersion,
					lastSourceVersionSeen: nextVersion,
					updatedBy: actor.id,
				},
				{ client: transaction },
			);
		}

		const version: TranslationVersionInput = {
			translationId: source.id,
			versionNumber: nextVersion,
			textBefore: previousText,
			textAfter: input.text,
			stateBefore,
			stateAfter,
			changedBy: actor.id,
			changeSource: attribution.importEventId ? 'import' : 'manual_edit',
			reason: input.minorChange ? 'Minor source text edit' : 'Source text updated',
			importEventId: attribution.importEventId ?? null,
		};
		const event: RecordDomainEventInput = {
			projectId: project.id,
			actorId: actor.id,
			eventType: 'source_item.updated',
			entityType: 'source_item',
			entityId: item.id,
			summary: `Source text updated${input.minorChange ? ' (minor change)' : ''}`,
			metadata: { previousText, newText: input.text, minorChange: input.minorChange },
		};

		if (input.minorChange) {
			return { source, versions: [version], events: [event] };
		}

		const invalidations = await this.invalidateReviewedTranslations(project, item, actor, transaction, attribution);

		return {
			source,
			versions: [version, ...invalidations.versions],
			events: [event, ...invalidations.events],
		};
	}

	private async invalidateReviewedTranslations(
		project: Project,
		item: SourceItem,
		actor: User,
		transaction: TransactionClientContract,
		attribution: ImportAttribution,
	) {
		const versions: TranslationVersionInput[] = [];
		const events: RecordDomainEventInput[] = [];

		for (const translation of item.translations) {
			if (
				translation.languageCode === project.defaultLanguage ||
				!REVIEWED_TRANSLATION_STATES.includes(translation.state as TranslationState)
			) {
				continue;
			}

			const previousState = translation.state;

			translation.state = 'outdated';
			translation.versionNumber += 1;
			translation.updatedBy = actor.id;

			await translation.useTransaction(transaction).save();

			versions.push({
				translationId: translation.id,
				versionNumber: translation.versionNumber,
				textBefore: translation.text,
				textAfter: translation.text,
				stateBefore: previousState,
				stateAfter: 'outdated',
				changedBy: actor.id,
				changeSource: 'source_change',
				reason: 'Source text changed',
				importEventId: attribution.importEventId ?? null,
			});
			events.push({
				projectId: project.id,
				actorId: actor.id,
				eventType: 'translation.outdated',
				entityType: 'translation',
				entityId: translation.id,
				summary: `Translation for "${item.keyMetadata.keyName}" became outdated in ${translation.languageCode}`,
				metadata: { languageCode: translation.languageCode, previousState, newState: 'outdated' },
			});
		}

		return { versions, events };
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
