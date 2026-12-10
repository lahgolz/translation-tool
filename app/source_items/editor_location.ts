import type { HttpContext } from '@adonisjs/core/http';

import type Project from '#projects/models/project';

import { SourceItemQuery } from './queries/source_item_query.ts';
import { indexTranslationsValidator, type TranslationFilters } from './validators/translations.ts';

export const TRANSLATION_EDITOR_ROUTE = 'projects.translations.index';
export const EDITOR_CHANGED_KEY = 'translationEditorChangedKey';

export async function editorLocation(project: Project, request: HttpContext['request'], query: SourceItemQuery) {
	const { languages, state = 'active' } = await indexTranslationsValidator.validate(request.qs());
	const languageCodes = query.languageCodes(project, languages);
	const filters: TranslationFilters = {};

	if (languages && languageCodes.length > 0) {
		filters.languages = languageCodes.join(',');
	}

	if (state !== 'active') {
		filters.state = state;
	}

	return {
		languageCodes,
		state,
		filters,
		backdrop: { route: TRANSLATION_EDITOR_ROUTE, params: { projectId: project.id }, qs: filters },
	};
}

export type EditorLocation = Awaited<ReturnType<typeof editorLocation>>;

export function editorSaved(
	{ response, session }: Pick<HttpContext, 'response' | 'session'>,
	location: EditorLocation,
	id: number,
	message: string,
) {
	session.flash('success', message);
	session.flash(EDITOR_CHANGED_KEY, id);

	return response.redirect().toRoute(TRANSLATION_EDITOR_ROUTE, location.backdrop.params, { qs: location.filters });
}
