import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { projectForRequest } from '#permissions/middleware/project_scope';

import { editorLocation, editorSaved } from '../lib/editor_location.ts';
import { EditorRejection } from '../lib/editor_rejection.ts';
import { requireEditorVersion } from '../lib/editor_source.ts';
import type { ReviewDecision } from '../lib/translation_review.ts';
import { EditorWrites } from '../services/editor_writes.ts';
import { editorVersionValidator, reviewTranslationValidator } from '../validators/translations.ts';

@inject()
export default class TranslationReviewsController {
	constructor(private writes: EditorWrites) {}

	async review(context: HttpContext) {
		return this.handle(context, 'review');
	}

	async approve(context: HttpContext) {
		return this.handle(context, 'approve');
	}

	async requestChanges(context: HttpContext) {
		return this.handle(context, 'request_changes');
	}

	private async handle(context: HttpContext, decision: ReviewDecision) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);

		try {
			const version = requireEditorVersion(
				project.defaultLanguage,
				await request.validateUsing(editorVersionValidator),
			);
			const { reason } = decision === 'request_changes' ? await request.validateUsing(reviewTranslationValidator) : {};
			const { id, isSource } = await this.writes.submit({
				project,
				itemId: params.id,
				language: params.language,
				actor: user,
				version,
				write: {
					kind: 'review',
					decision,
					reason,
				},
			});
			const subject = isSource ? 'Source text' : 'Translation';
			const messages = {
				approve: `${subject} approved`,
				request_changes: 'Changes requested',
				review: `${subject} marked as reviewed`,
			};

			return editorSaved({ response, session, location, id, message: messages[decision] });
		} catch (error) {
			if (!(error instanceof EditorRejection)) {
				throw error;
			}

			session.flash('error', error.message);

			return response.redirect().back();
		}
	}
}
