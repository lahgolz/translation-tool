import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { urlFor } from '@adonisjs/core/services/url_builder';

import { ProjectQuery } from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { EDITOR_CHANGED_KEY, editorLocation, editorSaved, TRANSLATION_EDITOR_ROUTE } from '../editor_location.ts';
import { assertEditorSource } from '../editor_source.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { SourceItemService } from '../services/source_item_service.ts';
import { TranslationEditor } from '../services/translation_editor.ts';
import { TranslationService } from '../services/translation_service.ts';
import {
	editorCursorValidator,
	editorSourceValidator,
	updateSourceTextValidator,
	updateTranslationValidator,
} from '../validators/translations.ts';

@inject()
export default class TranslationsController {
	constructor(
		private projectQuery: ProjectQuery,
		private sourceItemService: SourceItemService,
		private translationService: TranslationService,
		private keyPolicy: KeyPolicy,
		private sourceItemQuery: SourceItemQuery,
		private editor: TranslationEditor,
	) {}

	async index({ params, request, auth, inertia, breadcrumbs, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const indexPath = urlFor(TRANSLATION_EDITOR_ROUTE, location.backdrop.params);
		const { before } = inertia.requestInfo().onlyProps?.includes('keys')
			? await editorCursorValidator.validate(request.qs())
			: {};

		breadcrumbs.add(project.name, `/projects/${project.id}`);
		breadcrumbs.add('Translations', indexPath);

		return inertia.render('projects/translations/index', {
			project: ProjectTransformer.transform(project),
			languages: location.languageCodes,
			filters: location.filters,
			keys: inertia
				.scroll(
					async () => this.editor.window(project, user, location, before),
					(window) => ({
						pageName: 'before',
						currentPage: before ?? 'initial',
						nextPage: window.nextCursor,
						previousPage: null,
					}),
				)
				.matchOn('id'),
			state: location.state,
			breadcrumbs: breadcrumbs.get(),
			canCreate: async () => this.keyPolicy.canCreate(user, project),
			editorChange: inertia.optional(async () => {
				const id: unknown = session.flashMessages.get(EDITOR_CHANGED_KEY);

				return typeof id === 'number' ? this.editor.changedKey(project, user, location, id) : null;
			}),
			...(request.url() === indexPath && { modal: null }),
		});
	}

	async edit({ params, request, auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const detail = await this.editor.translation(project, user, params.id, params.language);

		return inertia
			.modal(
				'projects/translations/edit',
				{ project: ProjectTransformer.transform(project), filters: location.filters, ...detail },
				location.backdrop,
			)
			.forceBase();
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const isSourceMode = params.language === project.defaultLanguage;
		try {
			const { expectedDefaultLanguage } = await request.validateUsing(editorSourceValidator);

			assertEditorSource(project.defaultLanguage, expectedDefaultLanguage);

			const canEdit = isSourceMode
				? await this.keyPolicy.canEditSource(user, project)
				: await this.keyPolicy.canEditTranslation(user, project, params.language);

			if (!canEdit) {
				throw new Error(
					isSourceMode
						? "You don't have permission to edit source text."
						: "You don't have permission to edit this language.",
				);
			}

			if (isSourceMode) {
				const { text, minorChange } = await request.validateUsing(updateSourceTextValidator);

				await this.sourceItemService.updateSourceText(project, item, text, user, { minorChange: minorChange ?? false });
			} else {
				const { text } = await request.validateUsing(updateTranslationValidator);

				await this.translationService.update(project, item, params.language, text ?? '', user);
			}
		} catch (error) {
			const fallback = isSourceMode ? 'Could not update source text' : 'Could not update translation';

			session.flash('error', error instanceof Error ? error.message : fallback);

			return response.redirect().back();
		}

		return editorSaved(
			{ response, session },
			location,
			item.id,
			isSourceMode ? 'Source text updated' : 'Translation updated',
		);
	}
}
