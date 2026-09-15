import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
import TranslationService from '../services/translation_service.ts';

@inject()
export class UpdateTranslationAction {
	constructor(private translationService: TranslationService) {}

	async handle(project: Project, sourceItem: SourceItem, languageCode: string, text: string, actor: User) {
		return this.translationService.update(project, sourceItem, languageCode, text, actor);
	}
}

export default UpdateTranslationAction;
