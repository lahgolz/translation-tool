import type { HttpContext } from '@adonisjs/core/http';

import type Project from '#projects/models/project';

import { indexTranslationsValidator, type TranslationFilters } from '../validators/translations.ts';
import { selectEditorLanguages } from './editor_languages.ts';
import { compareText } from './utils.ts';

export const TRANSLATION_EDITOR_ROUTE = 'projects.translations.index';
export const EDITOR_CHANGED_KEY = 'translationEditorChangedKey';

export async function editorLocation(project: Project, request: HttpContext['request']) {
	const {
		languages,
		state = 'active',
		q,
		translationState,
		discussion,
		namespace,
		tags,
	} = await indexTranslationsValidator.validate(request.qs());
	const languageCodes = selectEditorLanguages(
		project.languages.map(({ languageCode }) => languageCode),
		languages,
	);
	const filters: TranslationFilters = {};

	if (languages && languageCodes.length > 0) {
		filters.languages = languageCodes.join(',');
	}

	if (state !== 'active') {
		filters.state = state;
	}

	if (q) {
		filters.q = q;
	}

	if (translationState) {
		filters.translationState = translationState;
	}

	if (discussion) {
		filters.discussion = discussion;
	}

	if (namespace !== undefined) {
		filters.namespace = namespace;
	}

	const normalizedTags = [
		...new Set(
			tags
				?.split(',')
				.map((tag) => tag.trim())
				.filter(Boolean),
		),
	].toSorted(compareText);

	if (normalizedTags.length > 0) {
		filters.tags = normalizedTags.join(',');
	}

	return {
		windowContext: JSON.stringify([
			project.id,
			project.defaultLanguage,
			state,
			languageCodes,
			q ?? null,
			translationState,
			discussion,
			namespace,
			normalizedTags,
		]),
		languageCodes,
		state,
		filters,
		backdrop: { route: TRANSLATION_EDITOR_ROUTE, params: { projectId: project.id }, qs: filters },
	};
}

export type EditorLocation = Awaited<ReturnType<typeof editorLocation>>;

export function editorSaved({
	response,
	session,
	location,
	id,
	message,
}: Pick<HttpContext, 'response' | 'session'> & {
	location: EditorLocation;
	id: number;
	message: string;
}) {
	session.flash('success', message);
	session.flash(EDITOR_CHANGED_KEY, id);

	return response.redirect().toRoute(TRANSLATION_EDITOR_ROUTE, location.backdrop.params, { qs: location.filters });
}
