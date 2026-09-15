import { inject } from '@adonisjs/core';
import database from '@adonisjs/lucid/services/db';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
import type { KeyPermissions } from '../policies/key_policy.ts';
import SourceItemService from '../services/source_item_service.ts';

function parseTags(input?: string | null): string[] {
	if (!input) {
		return [];
	}

	return input
		.split(',')
		.map((tag) => tag.trim())
		.filter(Boolean);
}

export interface UpdateKeyActionInput {
	keyName: string;
	namespace?: string | null;
	sourceText?: string;
	description?: string | null;
	tags?: string | null;
	characterLimit?: number | null;
	minorChange?: boolean;
}

@inject()
export class UpdateKeyAction {
	constructor(private sourceItemService: SourceItemService) {}

	async handle(
		project: Project,
		sourceItem: SourceItem,
		data: UpdateKeyActionInput,
		actor: User,
		permissions: Pick<KeyPermissions, 'canRename' | 'canEditMetadata'>,
	) {
		if (sourceItem.lifecycleState !== 'active') {
			throw new Error('Only active keys can be updated.');
		}

		const keyMetadata = sourceItem.keyMetadata;
		const currentSourceText = sourceItem.translations[0]?.text;
		const namespace = data.namespace ?? '';
		const tags = parseTags(data.tags);
		const description = data.description?.trim() ?? null;

		return database.transaction(async (transaction) => {
			if (permissions.canRename && data.keyName !== keyMetadata.keyName) {
				await this.sourceItemService.renameKey(sourceItem, data.keyName, actor, transaction);
			}

			const metadataChanged =
				namespace !== keyMetadata.namespace ||
				description !== keyMetadata.description ||
				JSON.stringify(tags) !== JSON.stringify(keyMetadata.tags) ||
				(data.characterLimit ?? null) !== keyMetadata.characterLimit;

			if (permissions.canEditMetadata && metadataChanged) {
				await this.sourceItemService.updateMetadata(
					sourceItem,
					{ namespace, description, tags, characterLimit: data.characterLimit ?? null },
					actor,
					transaction,
				);
			}

			if (permissions.canEditMetadata && data.sourceText !== undefined && data.sourceText !== currentSourceText) {
				await this.sourceItemService.updateSourceText(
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
}

export default UpdateKeyAction;
