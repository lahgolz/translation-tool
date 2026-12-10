import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { ProjectQuery } from '#projects/queries/project_query';

import { editorLocation, editorSaved } from '../editor_location.ts';
import { assertEditorSource } from '../editor_source.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { TranslationService } from '../services/translation_service.ts';
import type { ReviewDecision } from '../translation_review.ts';
import { editorSourceValidator, reviewTranslationValidator } from '../validators/translations.ts';

@inject()
export default class TranslationReviewsController {
	constructor(
		private projectQuery: ProjectQuery,
		private sourceItemQuery: SourceItemQuery,
		private keyPolicy: KeyPolicy,
		private translationService: TranslationService,
	) {}

	async review(context: HttpContext) {
		return this.handle(context, 'review');
	}

	async approve(context: HttpContext) {
		return this.handle(context, 'approve');
	}

	async requestChanges(context: HttpContext) {
		return this.handle(context, 'request_changes');
	}

	private async handle({ params, request, auth, response, session }: HttpContext, decision: ReviewDecision) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const sourceItem = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const languageCode = params.language;
		const canDecideTranslation = await this.keyPolicy.canDecideTranslation(user, project, languageCode, decision);

		if (!canDecideTranslation) {
			session.flash('error', "You don't have permission to review this language.");

			return response.redirect().back();
		}

		try {
			const { expectedDefaultLanguage } = await request.validateUsing(editorSourceValidator);

			assertEditorSource(project.defaultLanguage, expectedDefaultLanguage);

			const { reason } = decision === 'request_changes' ? await request.validateUsing(reviewTranslationValidator) : {};

			await this.translationService.reviewDecision(project, sourceItem, languageCode, decision, user, reason);
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not update translation review state.');

			return response.redirect().back();
		}

		const subject = languageCode === project.defaultLanguage ? 'Source text' : 'Translation';

		const messages = {
			approve: `${subject} approved`,
			request_changes: 'Changes requested',
			review: `${subject} marked as reviewed`,
		};

		return editorSaved({ response, session }, location, sourceItem.id, messages[decision]);
	}
}
