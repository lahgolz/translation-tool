import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
import SourceItemService from '../services/source_item_service.ts';

@inject()
export class UpdateSourceTextAction {
	constructor(private sourceItemService: SourceItemService) {}

	async handle(project: Project, sourceItem: SourceItem, text: string, actor: User, minorChange: boolean) {
		return this.sourceItemService.updateSourceText(project, sourceItem, text, actor, { minorChange });
	}
}

export default UpdateSourceTextAction;
