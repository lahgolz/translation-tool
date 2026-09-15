import { inject } from '@adonisjs/core';

import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
import SourceItemService from '../services/source_item_service.ts';

@inject()
export class ArchiveKeyAction {
	constructor(private sourceItemService: SourceItemService) {}

	async handle(sourceItem: SourceItem, reason: string, actor: User) {
		return this.sourceItemService.archiveKey(sourceItem, reason, actor);
	}
}

export default ArchiveKeyAction;
