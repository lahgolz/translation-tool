import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { urlFor } from '~/client';

export type EditorWindow = { data: Data.SourceItems.KeyTranslations[]; nextCursor: number | null };
export type EditorChange = { id: number; row: Data.SourceItems.KeyTranslations | null };

export const EDITOR_MUTATION_OPTIONS = {
	only: ['editorChange', 'modal'],
	preserveScroll: true,
	preserveState: true,
	replace: true,
};

export function closeEditorModal(projectId: number, filters: TranslationFilters) {
	router.replace({
		url: urlFor('projects.translations.index', { projectId }, { qs: filters }),
		preserveScroll: true,
		preserveState: true,
		props: (props) => ({ ...props, modal: null }),
	});
}

export function updateEditorWindow(page: Page) {
	const editorChange = page.props.editorChange as EditorChange | null | undefined;

	if (!editorChange || !page.flash.success) {
		return;
	}

	const { id, row } = editorChange;

	router.replace({
		preserveScroll: true,
		preserveState: true,
		preserveFlash: true,
		props: (props) => {
			const keys = props.keys as EditorWindow;
			const data = keys.data.filter((key) => key.id !== id);

			if (row && (keys.nextCursor === null || id >= (keys.data.at(-1)?.id ?? 0))) {
				data.push(row);
				data.sort((a, b) => b.id - a.id);
			}

			return { ...props, keys: { ...keys, data }, editorChange: null };
		},
	});
}
