import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { urlFor } from '@adonisjs/core/services/url_builder';

import { projectForRequest } from '#permissions/middleware/project_scope';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { EDITOR_CHANGED_KEY, editorLocation, editorSaved, TRANSLATION_EDITOR_ROUTE } from '../lib/editor_location.ts';
import { EditorRejection } from '../lib/editor_rejection.ts';
import { requireEditorVersion } from '../lib/editor_source.ts';
import { encodeEditorKeyPosition } from '../lib/key_order.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { EditorWrites } from '../services/editor_writes.ts';
import { TranslationEditor } from '../services/translation_editor.ts';
import {
	editorCursorValidator,
	editorVersionValidator,
	updateSourceTextValidator,
	updateTranslationValidator,
} from '../validators/translations.ts';

@inject()
export default class TranslationsController {
	constructor(
		private writes: EditorWrites,
		private keyPolicy: KeyPolicy,
		private editor: TranslationEditor,
	) {}

	async index(context: HttpContext) {
		const { request, auth, inertia, breadcrumbs, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);
		const indexPath = urlFor(TRANSLATION_EDITOR_ROUTE, location.backdrop.params);
		const { before, editorContext } = inertia.requestInfo().onlyProps?.includes('keys')
			? await editorCursorValidator.validate(request.qs())
			: {};

		breadcrumbs.add(project.name, `/projects/${project.id}`);
		breadcrumbs.add('Translations', indexPath);

		return inertia.render('projects/translations/index', {
			project: ProjectTransformer.transform(project),
			languages: location.languageCodes,
			editorContext: location.windowContext,
			filters: location.filters,
			filterOptions: async () => this.editor.filterOptions(project, location),
			keys: inertia
				.scroll(
					async () =>
						before !== undefined && editorContext !== undefined && editorContext !== location.windowContext
							? { context: location.windowContext, data: [], nextPosition: null, total: 0 }
							: this.editor.window({ project, user, location, before }),
					(window) => ({
						pageName: 'before',
						currentPage: before ? encodeEditorKeyPosition(before) : 'initial',
						nextPage: window.nextPosition ? encodeEditorKeyPosition(window.nextPosition) : null,
						previousPage: null,
					}),
				)
				.matchOn('id'),
			state: location.state,
			breadcrumbs: breadcrumbs.get(),
			canCreate: async () => this.keyPolicy.canCreate(user, project),
			editorChange: inertia.optional(async () => {
				const id: unknown = session.flashMessages.get(EDITOR_CHANGED_KEY);

				return typeof id === 'number' ? this.editor.changedKey({ project, user, location, id }) : null;
			}),
			...(request.url() === indexPath && { modal: null }),
		});
	}

	async edit(context: HttpContext) {
		const { params, request, auth, inertia } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);
		const detail = await this.editor.translation({ project, user, id: params.id, language: params.language });

		return inertia
			.modal(
				'projects/translations/edit',
				{
					project: ProjectTransformer.transform(project),
					filters: location.filters,
					showComments: request.qs().comments === '1',
					...detail,
				},
				location.backdrop,
			)
			.forceBase();
	}

	async update(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);

		try {
			const version = requireEditorVersion(
				project.defaultLanguage,
				await request.validateUsing(editorVersionValidator),
			);
			const input =
				params.language === project.defaultLanguage
					? await request.validateUsing(updateSourceTextValidator)
					: await request.validateUsing(updateTranslationValidator);
			const { id, isSource } = await this.writes.submit({
				project,
				itemId: params.id,
				language: params.language,
				actor: user,
				version,
				write: {
					kind: 'edit',
					...input,
					text: input.text ?? '',
				},
			});

			return editorSaved({
				response,
				session,
				location,
				id,
				message: isSource ? 'Source text updated' : 'Translation updated',
			});
		} catch (error) {
			if (!(error instanceof EditorRejection)) {
				throw error;
			}

			session.flash('error', error.message);

			return response.redirect().back();
		}
	}
}
