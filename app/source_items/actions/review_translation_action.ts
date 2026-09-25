import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type SourceItem from '../models/source_item.ts';
import TranslationService from '../services/translation_service.ts';

export type ReviewDecision = 'review' | 'approve' | 'request_changes';

@inject()
export class ReviewTranslationAction {
	constructor(private translationService: TranslationService) {}

	async handle(
		project: Project,
		sourceItem: SourceItem,
		languageCode: string,
		decision: ReviewDecision,
		actor: User,
		reason?: string,
	) {
		switch (decision) {
			case 'review':
				return this.translationService.review(project, sourceItem, languageCode, actor);

			case 'approve':
				return this.translationService.approve(project, sourceItem, languageCode, actor);

			case 'request_changes':
				return this.translationService.requestChanges(project, sourceItem, languageCode, actor, reason);

			default:
				throw new Error(`Invalid review decision: ${decision as string}`);
		}
	}
}

export default ReviewTranslationAction;
