import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { urlFor } from '@adonisjs/core/services/url_builder';

import ProjectQuery from '#projects/queries/project_query';

import KeyPolicy from '../policies/key_policy.ts';
import SourceItemQuery from '../queries/source_item_query.ts';
import type { ReviewDecision } from '../services/translation_service.ts';
import TranslationService from '../services/translation_service.ts';
import { reviewTranslationValidator } from '../validators/translations.ts';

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
		const project = await this.projectQuery.findBySlug(params.slug);
		const sourceItem = await this.sourceItemQuery.findKey(project, params.id);
		const languageCode = params.language;
		const canReview = await this.keyPolicy.canReviewTranslation(user, project, languageCode);
		const canApprove = await this.keyPolicy.canApproveTranslation(user, project, languageCode);

		if ((decision === 'approve' && !canApprove) || (decision !== 'approve' && !canReview)) {
			session.flash('error', "You don't have permission to review this language.");

			return response.redirect().back();
		}

		try {
			const { reason } = decision === 'request_changes' ? await request.validateUsing(reviewTranslationValidator) : {};

			await this.translationService.reviewDecision(project, sourceItem, languageCode, decision, user, reason);
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not update translation review state.');

			return response.redirect().back();
		}

		const subject = languageCode === project.defaultLanguage ? 'Source text' : 'Translation';

		session.flash(
			'success',
			decision === 'approve'
				? `${subject} approved`
				: decision === 'request_changes'
					? 'Changes requested'
					: `${subject} marked as reviewed`,
		);

		const languages = request.qs().languages;

		return response
			.redirect()
			.toPath(urlFor('projects.translations.index', { slug: project.slug }, { qs: languages ? { languages } : {} }));
	}
}
