import { inject } from '@adonisjs/core';
import { Exception } from '@adonisjs/core/exceptions';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import Project from '#projects/models/project';
import User from '#users/models/user';

import { EditorRejection } from '../lib/editor_rejection.ts';
import { assertEditorSource } from '../lib/editor_source.ts';
import { canEditSourceItem, canRestoreSourceItem, shouldChangeKeyLifecycle } from '../lib/source_item_lifecycle.ts';
import { sourceChangeInvalidatesTranslation } from '../lib/translation_review.ts';
import type { ImportAttribution } from '../lib/types.ts';
import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import type { KeyPermissions } from '../policies/key_policy.ts';
import { DomainEventService, type RecordDomainEventInput } from './domain_event_service.ts';
import {
	CLEARED_REVIEW,
	requireDistinctTranslations,
	type TranslationChange,
	TranslationChanges,
} from './translation_changes.ts';

const BATCH_SIZE = 200;
const HTTP_FORBIDDEN = 403;

type SourceTextInput = { sourceItemId: number; text: string; minorChange: boolean };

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
	keyName?: string;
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

export class KeyIdentityConflict extends Error {
	constructor(keyName: string, namespace: string) {
		super(`Key "${keyName}" already exists in namespace "${namespace || '(none)'}" for this project.`);
	}
}

type KeyLifecycleChange =
	| { state: 'archived'; reason: string }
	| { state: 'trashed' }
	| { state: 'active'; permissions: Pick<KeyPermissions, 'canArchive' | 'canTrash'> };

@inject()
export class SourceItemService {
	constructor(
		private domainEventService: DomainEventService,
		private translationChanges: TranslationChanges,
	) {}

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

		assertEditorSource(lockedProject.defaultLanguage, project.defaultLanguage);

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
					throw new KeyIdentityConflict(data.keyName, data.namespace ?? '');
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

			await this.translationChanges.write(
				batch.map((data, offset) => ({
					sourceItemId: items[offset].id,
					languageCode: lockedProject.defaultLanguage,
					text: data.sourceText,
					state: data.sourceText.length > 0 ? 'translated' : 'untranslated',
					changeSource: attribution.importEventId ? 'import' : 'manual_edit',
					reason: 'Key created',
					event: {
						eventType: 'source_item.created',
						entityType: 'source_item',
						entityId: items[offset].id,
						summary: `Key "${data.keyName}" created`,
						metadata: { keyName: data.keyName, namespace: data.namespace ?? '' },
					},
				})),
				{ projectId: project.id, actorId: actor.id, transaction, ...attribution },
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
		transaction?: TransactionClientContract,
	): Promise<void> {
		if (!transaction) {
			return database.transaction(async (client) =>
				this.updateKey(project, sourceItem, data, actor, permissions, client),
			);
		}

		await this.updateKeyMetadata(
			sourceItem,
			permissions.canRename ? data.keyName : undefined,
			permissions.canEditMetadata
				? {
						namespace: data.namespace ?? '',
						description: data.description?.trim() ?? null,
						tags: this.parseTags(data.tags),
						characterLimit: data.characterLimit ?? null,
					}
				: {},
			actor,
			transaction,
		);

		if (permissions.canEditMetadata && data.sourceText !== undefined) {
			await this.updateSourceText(
				project,
				sourceItem,
				data.sourceText,
				actor,
				{ minorChange: data.minorChange ?? false },
				transaction,
			);
		}
	}

	async renameKey(
		sourceItem: SourceItem,
		newKeyName: string,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<KeyMetadata> {
		return this.updateKeyMetadata(sourceItem, newKeyName, {}, actor, transaction);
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
		inputs: SourceTextInput[],
		actor: User,
		// oxlint-disable-next-line unicorn-js/prefer-options-parameter -- Preserve the positional transaction argument.
		transaction?: TransactionClientContract,
		attribution: ImportAttribution = {},
	): Promise<Translation[]> {
		if (inputs.length === 0) {
			return [];
		}

		requireDistinctTranslations(inputs.map(({ sourceItemId }) => String(sourceItemId)));

		if (!transaction) {
			return database.transaction(async (trx) => this.updateSourceTexts(project, inputs, actor, trx, attribution));
		}

		const lockedProject = await this.lockProject(project.id, transaction);

		assertEditorSource(lockedProject.defaultLanguage, project.defaultLanguage);

		const results: Translation[] = [];

		for (let index = 0; index < inputs.length; index += BATCH_SIZE) {
			const batch = inputs.slice(index, index + BATCH_SIZE);

			results.push(
				...(await this.writeSourceTextBatch(lockedProject, batch, {
					projectId: project.id,
					actorId: actor.id,
					transaction,
					...attribution,
				})),
			);
		}

		return results;
	}

	async updateMetadata(
		sourceItem: SourceItem,
		data: UpdateKeyMetadataInput,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<KeyMetadata> {
		return this.updateKeyMetadata(sourceItem, undefined, data, actor, transaction);
	}

	async archiveKey(
		sourceItem: SourceItem,
		reason: string,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<SourceItem> {
		return this.changeLifecycle(sourceItem, { state: 'archived', reason }, actor, transaction);
	}

	async trashKey(sourceItem: SourceItem, actor: User, transaction?: TransactionClientContract): Promise<SourceItem> {
		return this.changeLifecycle(sourceItem, { state: 'trashed' }, actor, transaction);
	}

	async restore(
		sourceItem: SourceItem,
		actor: User,
		permissions: Pick<KeyPermissions, 'canArchive' | 'canTrash'>,
		transaction?: TransactionClientContract,
	): Promise<SourceItem> {
		return this.changeLifecycle(sourceItem, { state: 'active', permissions }, actor, transaction);
	}

	private async updateKeyMetadata(
		sourceItem: SourceItem,
		name: string | undefined,
		data: UpdateKeyMetadataInput,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<KeyMetadata> {
		if (!transaction) {
			return database.transaction(async (trx) => this.updateKeyMetadata(sourceItem, name, data, actor, trx));
		}

		const item = await this.lockKey(sourceItem, transaction);

		this.requireActiveKey(item);

		const metadata = await KeyMetadata.query({ client: transaction }).where('sourceItemId', item.id).firstOrFail();
		const previousKeyName = metadata.keyName;
		const keyName = name ?? previousKeyName;
		const namespace = data.namespace ?? metadata.namespace;

		if (
			(keyName !== previousKeyName || namespace !== metadata.namespace) &&
			(await this.findKeyMetadata(item.projectId, namespace, keyName, transaction))
		) {
			throw new KeyIdentityConflict(keyName, namespace);
		}

		metadata.merge(data);

		const metadataChanged = metadata.$isDirty;

		metadata.keyName = keyName;

		if (!metadata.$isDirty) {
			return metadata;
		}

		await metadata.save();

		const events: RecordDomainEventInput[] = [];
		const subject = { projectId: item.projectId, actorId: actor.id, entityType: 'source_item', entityId: item.id };

		if (keyName !== previousKeyName) {
			events.push({
				...subject,
				eventType: 'key.renamed',
				summary: `Key renamed from "${previousKeyName}" to "${keyName}"`,
				metadata: { previousKeyName, newKeyName: keyName },
			});
		}

		if (metadataChanged) {
			events.push({
				...subject,
				eventType: 'source_item.updated',
				summary: 'Key metadata updated',
				metadata: { ...data },
			});
		}

		await this.domainEventService.recordMany(events, transaction);

		return metadata;
	}

	private async changeLifecycle(
		sourceItem: SourceItem,
		change: KeyLifecycleChange,
		actor: User,
		transaction?: TransactionClientContract,
	): Promise<SourceItem> {
		if (!transaction) {
			return database.transaction(async (trx) => this.changeLifecycle(sourceItem, change, actor, trx));
		}

		const item = await this.lockKey(sourceItem, transaction);
		const from = item.lifecycleState;

		if (!shouldChangeKeyLifecycle(from, change.state)) {
			return item;
		}

		const subject = { projectId: item.projectId, actorId: actor.id, entityType: 'source_item', entityId: item.id };
		let event: RecordDomainEventInput;

		switch (change.state) {
			case 'archived': {
				const metadata = await KeyMetadata.query({ client: transaction }).where('sourceItemId', item.id).firstOrFail();

				await metadata.merge({ archivedAt: DateTime.now(), archivedBy: actor.id, archiveReason: change.reason }).save();

				event = {
					...subject,
					eventType: 'source_item.archived',
					summary: `Key "${metadata.keyName}" archived`,
					metadata: { reason: change.reason },
				};

				break;
			}

			case 'trashed': {
				event = { ...subject, eventType: 'source_item.trashed', summary: 'Key moved to trash' };

				break;
			}

			case 'active': {
				if (!canRestoreSourceItem(from, change.permissions)) {
					throw new Exception('You do not have permission to restore this key.', { status: HTTP_FORBIDDEN });
				}

				event = {
					...subject,
					eventType: 'source_item.restored',
					summary: `Key restored from ${from}`,
					metadata: { restoredFrom: from },
				};

				break;
			}

			default: {
				throw new Error('Unknown key lifecycle change.');
			}
		}

		await item.merge({ lifecycleState: change.state }).save();
		await this.domainEventService.record(event, transaction);

		return item;
	}

	private async lockKey(sourceItem: SourceItem, transaction: TransactionClientContract) {
		await this.lockProject(sourceItem.projectId, transaction);

		return SourceItem.query({ client: transaction })
			.where('projectId', sourceItem.projectId)
			.where('id', sourceItem.id)
			.where('type', 'key')
			.forUpdate()
			.firstOrFail();
	}

	private requireActiveKey(sourceItem: SourceItem) {
		if (!canEditSourceItem(sourceItem.lifecycleState)) {
			throw new EditorRejection('Only active keys can be updated.');
		}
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

	private async writeSourceTextBatch(
		project: Project,
		batch: SourceTextInput[],
		context: Parameters<TranslationChanges['write']>[1],
	) {
		const { transaction } = context;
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
		const changes: TranslationChange[] = [];
		const sources = new Map<number, Translation>();

		for (const input of batch) {
			const item = byId.get(input.sourceItemId);

			if (!item) {
				throw new EditorRejection('Only active keys can be updated.');
			}

			this.requireActiveKey(item);

			const source = item.translations.find((translation) => translation.languageCode === project.defaultLanguage);

			if (source && source.text === input.text) {
				sources.set(item.id, source);
				continue;
			}

			changes.push(...this.sourceTextChanges(project, item, source, input, context));
		}

		const updated = await this.translationChanges.write(changes, context);

		for (const translation of updated) {
			if (translation.languageCode === project.defaultLanguage) {
				sources.set(translation.sourceItemId, translation);
			}
		}

		return batch.map(({ sourceItemId }) => {
			const source = sources.get(sourceItemId);

			if (!source) {
				throw new Error('The written source text was not found.');
			}

			return source;
		});
	}

	private sourceTextChanges(
		project: Project,
		item: SourceItem,
		source: Translation | undefined,
		input: { text: string; minorChange: boolean },
		attribution: ImportAttribution,
	): TranslationChange[] {
		const changes: TranslationChange[] = [
			{
				sourceItemId: item.id,
				languageCode: project.defaultLanguage,
				current: source,
				text: input.text,
				state: input.text.length > 0 ? 'translated' : 'untranslated',
				details: CLEARED_REVIEW,
				changeSource: attribution.importEventId ? 'import' : 'manual_edit',
				reason: input.minorChange ? 'Minor source text edit' : 'Source text updated',
				event: {
					eventType: 'source_item.updated',
					entityType: 'source_item',
					entityId: item.id,
					summary: `Source text updated${input.minorChange ? ' (minor change)' : ''}`,
					metadata: { previousText: source?.text ?? null, newText: input.text, minorChange: input.minorChange },
				},
			},
		];

		if (input.minorChange) {
			return changes;
		}

		for (const translation of item.translations) {
			if (!sourceChangeInvalidatesTranslation(project.defaultLanguage, translation)) {
				continue;
			}

			changes.push({
				sourceItemId: item.id,
				languageCode: translation.languageCode,
				current: translation,
				text: translation.text,
				state: 'outdated',
				changeSource: 'source_change',
				reason: 'Source text changed',
				event: {
					eventType: 'translation.outdated',
					entityType: 'translation',
					summary: `Translation for "${item.keyMetadata.keyName}" became outdated in ${translation.languageCode}`,
					metadata: { languageCode: translation.languageCode, previousState: translation.state, newState: 'outdated' },
				},
			});
		}

		return changes;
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
