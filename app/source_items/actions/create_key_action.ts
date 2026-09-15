import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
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

export interface CreateKeyActionInput {
	keyName: string;
	namespace?: string | null;
	sourceText: string;
	description?: string | null;
	tags?: string | null;
	characterLimit?: number | null;
}

@inject()
export class CreateKeyAction {
	constructor(private sourceItemService: SourceItemService) {}

	async handle(project: Project, data: CreateKeyActionInput, actor: User): Promise<SourceItem> {
		return this.sourceItemService.createKey(
			project,
			{
				keyName: data.keyName,
				namespace: data.namespace ?? undefined,
				sourceText: data.sourceText,
				description: data.description,
				tags: parseTags(data.tags),
				characterLimit: data.characterLimit,
			},
			actor,
		);
	}
}

export default CreateKeyAction;
