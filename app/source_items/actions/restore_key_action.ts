import { inject } from '@adonisjs/core';

import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
import SourceItemService from '../services/source_item_service.ts';

@inject()
export class RestoreKeyAction {
	constructor(private sourceItemService: SourceItemService) {}

	async handle(sourceItem: SourceItem, actor: User) {
		return this.sourceItemService.restore(sourceItem, actor);
	}
}

export default RestoreKeyAction;
