import { inject } from '@adonisjs/core';
import { Exception } from '@adonisjs/core/exceptions';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import { DomainEventService, type RecordDomainEventInput } from '#common/services/domain_event_service';
import type Project from '#projects/models/project';
import User from '#users/models/user';

import { EditorRejection } from '../lib/editor_rejection.ts';
import { keyIdentity } from '../lib/key_identity.ts';
import { type ProjectWriteClient, withProjectWrite } from '../lib/project_write.ts';
import { canEditSourceItem, canRestoreSourceItem, shouldChangeKeyLifecycle } from '../lib/source_item_lifecycle.ts';
import { assertSourceTextLength } from '../lib/source_text.ts';
import { sourceChangeInvalidatesTranslation } from '../lib/translation_review.ts';
import type { ImportAttribution } from '../lib/types.ts';
import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import type { KeyPermissions } from '../policies/key_policy.ts';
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

	async createKey({
		project,
		data,
		actor,
		client,
		attribution = {},
	}: {
		project: Project;
		data: CreateKeyInput;
		actor: User;
		client?: ProjectWriteClient;
		attribution?: ImportAttribution;
	}): Promise<SourceItem> {
		const created = await this.createKeys({ project, inputs: [data], actor, client, attribution });
		const item = created.get(keyIdentity(data.namespace ?? '', data.keyName));

		if (!item) {
			throw new Error('Created key was not returned.');
		}

		return item;
	}

	async createKeys({
		project,
		inputs,
		actor,
		client,
		attribution = {},
	}: {
		project: Project;
		inputs: CreateKeyInput[];
		actor: User;
		client?: ProjectWriteClient;
		attribution?: ImportAttribution;
	}): Promise<Map<string, SourceItem>> {
		if (inputs.length === 0) {
			return new Map();
		}

		assertSourceTextLength(inputs.map(({ sourceText }) => sourceText));

		return withProjectWrite(
			project,
			async ({ project: lockedProject, transaction }) => {
				const created = new Map<string, SourceItem>();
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
					const identities = new Set(existing.map((key) => keyIdentity(key.namespace, key.keyName)));
					const items: { data: CreateKeyInput; item: SourceItem }[] = [];

					for (const data of batch) {
						const identity = keyIdentity(data.namespace ?? '', data.keyName);

						if (identities.has(identity)) {
							throw new KeyIdentityConflict(data.keyName, data.namespace ?? '');
						}

						identities.add(identity);

						const item = await SourceItem.create(
							{
								projectId: project.id,
								type: 'key',
								lifecycleState: 'active',
								context: data.context ?? null,
								createdBy: actor.id,
							},
							{ client: transaction },
						);

						items.push({ data, item });
						created.set(identity, item);
					}

					await transaction.table('key_metadata').multiInsert(
						items.map(({ data, item }) => ({
							source_item_id: item.id,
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
						items.map(({ data, item }) => ({
							sourceItemId: item.id,
							languageCode: lockedProject.defaultLanguage,
							text: data.sourceText,
							state: data.sourceText.length > 0 ? 'translated' : 'untranslated',
							changeSource: attribution.importEventId ? 'import' : 'manual_edit',
							reason: 'Key created',
							event: {
								eventType: 'source_item.created',
								entityType: 'source_item',
								entityId: item.id,
								summary: `Key "${data.keyName}" created`,
								metadata: { keyName: data.keyName, namespace: data.namespace ?? '' },
							},
						})),
						{ projectId: project.id, actorId: actor.id, transaction, ...attribution },
					);
				}

				return created;
			},
			client,
		);
	}

	async updateKey({
		project,
		sourceItem,
		data,
		actor,
		permissions,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		data: UpdateKeyInput;
		actor: User;
		permissions: Pick<KeyPermissions, 'canRename' | 'canEditMetadata'>;
		client?: ProjectWriteClient;
	}): Promise<void> {
		return withProjectWrite(
			project,
			async (scope) => {
				await this.updateKeyMetadata({
					sourceItem,
					name: permissions.canRename ? data.keyName : undefined,
					data: permissions.canEditMetadata ? this.metadataPatch(data) : {},
					actor,
					client: scope,
				});

				if (permissions.canEditMetadata && data.sourceText !== undefined) {
					await this.updateSourceText({
						project: scope.project,
						sourceItem,
						newText: data.sourceText,
						actor,
						options: { minorChange: data.minorChange ?? false },
						client: scope,
					});
				}
			},
			client,
		);
	}

	async renameKey({
		sourceItem,
		newKeyName,
		actor,
		client,
	}: {
		sourceItem: SourceItem;
		newKeyName: string;
		actor: User;
		client?: ProjectWriteClient;
	}): Promise<KeyMetadata> {
		return this.updateKeyMetadata({ sourceItem, name: newKeyName, data: {}, actor, client });
	}

	async updateSourceText({
		project,
		sourceItem,
		newText,
		actor,
		options,
		client,
	}: {
		project: Project;
		sourceItem: SourceItem;
		newText: string;
		actor: User;
		options: { minorChange: boolean } & ImportAttribution;
		client?: ProjectWriteClient;
	}): Promise<Translation> {
		const [translation] = await this.updateSourceTexts({
			project,
			inputs: [{ sourceItemId: sourceItem.id, text: newText, minorChange: options.minorChange }],
			actor,
			client,
			attribution: options,
		});

		return translation;
	}

	async updateSourceTexts({
		project,
		inputs,
		actor,
		client,
		attribution = {},
	}: {
		project: Project;
		inputs: SourceTextInput[];
		actor: User;
		client?: ProjectWriteClient;
		attribution?: ImportAttribution;
	}): Promise<Translation[]> {
		if (inputs.length === 0) {
			return [];
		}

		requireDistinctTranslations(inputs.map(({ sourceItemId }) => String(sourceItemId)));

		assertSourceTextLength(inputs.map(({ text }) => text));

		return withProjectWrite(
			project,
			async ({ project: lockedProject, transaction }) => {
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
			},
			client,
		);
	}

	async updateMetadata({
		sourceItem,
		data,
		actor,
		client,
	}: {
		sourceItem: SourceItem;
		data: UpdateKeyMetadataInput;
		actor: User;
		client?: ProjectWriteClient;
	}): Promise<KeyMetadata> {
		return this.updateKeyMetadata({ sourceItem, name: undefined, data, actor, client });
	}

	async archiveKey({
		sourceItem,
		reason,
		actor,
		client,
	}: {
		sourceItem: SourceItem;
		reason: string;
		actor: User;
		client?: ProjectWriteClient;
	}): Promise<SourceItem> {
		return this.changeLifecycle({ sourceItem, change: { state: 'archived', reason }, actor, client });
	}

	async trashKey(sourceItem: SourceItem, actor: User, client?: ProjectWriteClient): Promise<SourceItem> {
		return this.changeLifecycle({ sourceItem, change: { state: 'trashed' }, actor, client });
	}

	async restore({
		sourceItem,
		actor,
		permissions,
		client,
	}: {
		sourceItem: SourceItem;
		actor: User;
		permissions: Pick<KeyPermissions, 'canArchive' | 'canTrash'>;
		client?: ProjectWriteClient;
	}): Promise<SourceItem> {
		return this.changeLifecycle({ sourceItem, change: { state: 'active', permissions }, actor, client });
	}

	private metadataPatch(data: UpdateKeyInput): UpdateKeyMetadataInput {
		return {
			...(data.namespace !== undefined && { namespace: data.namespace ?? '' }),
			...(data.description !== undefined && { description: data.description?.trim() || null }),
			...(data.tags !== undefined && { tags: this.parseTags(data.tags) }),
			...(data.characterLimit !== undefined && { characterLimit: data.characterLimit }),
		};
	}

	private async updateKeyMetadata({
		sourceItem,
		name,
		data,
		actor,
		client,
	}: {
		sourceItem: SourceItem;
		name: string | undefined;
		data: UpdateKeyMetadataInput;
		actor: User;
		client?: ProjectWriteClient;
	}): Promise<KeyMetadata> {
		return withProjectWrite(
			sourceItem.projectId,
			async ({ transaction }) => {
				const item = await this.lockKey(sourceItem, transaction);

				this.requireActiveKey(item);

				const metadata = await KeyMetadata.query({ client: transaction }).where('sourceItemId', item.id).firstOrFail();
				const previousKeyName = metadata.keyName;
				const keyName = name ?? previousKeyName;
				const namespace = data.namespace ?? metadata.namespace;

				if (
					(keyName !== previousKeyName || namespace !== metadata.namespace) &&
					(await this.findKeyMetadata({ projectId: item.projectId, namespace, keyName, transaction }))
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
			},
			client,
		);
	}

	private async changeLifecycle({
		sourceItem,
		change,
		actor,
		client,
	}: {
		sourceItem: SourceItem;
		change: KeyLifecycleChange;
		actor: User;
		client?: ProjectWriteClient;
	}): Promise<SourceItem> {
		return withProjectWrite(
			sourceItem.projectId,
			async ({ transaction }) => {
				const item = await this.lockKey(sourceItem, transaction);
				const from = item.lifecycleState;

				if (!shouldChangeKeyLifecycle(from, change.state)) {
					return item;
				}

				const subject = { projectId: item.projectId, actorId: actor.id, entityType: 'source_item', entityId: item.id };
				let event: RecordDomainEventInput;

				switch (change.state) {
					case 'archived': {
						const metadata = await KeyMetadata.query({ client: transaction })
							.where('sourceItemId', item.id)
							.firstOrFail();

						await metadata
							.merge({ archivedAt: DateTime.now(), archivedBy: actor.id, archiveReason: change.reason })
							.save();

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
			},
			client,
		);
	}

	private async lockKey(sourceItem: SourceItem, transaction: TransactionClientContract) {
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

			changes.push(...this.sourceTextChanges({ project, item, source, input, attribution: context }));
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

	private sourceTextChanges({
		project,
		item,
		source,
		input,
		attribution,
	}: {
		project: Project;
		item: SourceItem;
		source: Translation | undefined;
		input: { text: string; minorChange: boolean };
		attribution: ImportAttribution;
	}): TranslationChange[] {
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
					includeTextChange: true,
					metadata: { minorChange: input.minorChange },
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
					includeStateChange: true,
					metadata: { languageCode: translation.languageCode },
				},
			});
		}

		return changes;
	}

	private async findKeyMetadata({
		projectId,
		namespace,
		keyName,
		transaction,
	}: {
		projectId: number;
		namespace: string;
		keyName: string;
		transaction: TransactionClientContract;
	}) {
		return KeyMetadata.query({ client: transaction })
			.where('projectId', projectId)
			.andWhere('namespace', namespace)
			.andWhere('keyName', keyName)
			.first();
	}
}

export default SourceItemService;
