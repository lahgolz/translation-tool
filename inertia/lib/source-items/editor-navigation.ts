import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { urlFor } from '~/client';

export type EditorWindow = { context: string; data: Data.SourceItems.KeyTranslations[]; nextCursor: number | null };
export type EditorChange = {
	context: string;
	filters: TranslationFilters;
	id: number;
	row: Data.SourceItems.KeyTranslations | null;
};

export const EDITOR_MUTATION_OPTIONS = {
	only: ['editorChange', 'modal'],
	preserveScroll: true,
	preserveState: true,
	replace: true,
};

function editorUrl(projectId: number, filters: TranslationFilters) {
	return urlFor('projects.translations.index', { projectId }, { qs: filters });
}

export function closeEditorModal(projectId: number, filters: TranslationFilters) {
	router.replace({
		url: editorUrl(projectId, filters),
		preserveScroll: true,
		preserveState: true,
		props: (props) => ({ ...props, modal: null }),
	});
}

export function reloadEditorWindow(projectId: number, filters: TranslationFilters, changedId?: number) {
	const viewportRow = [...document.querySelectorAll<HTMLElement>('[data-editor-row]')].find(
		(row) => row.getBoundingClientRect().bottom > 0,
	);
	const anchorId = viewportRow?.id ?? (changedId === undefined ? undefined : `editor-row-${changedId}`);
	const offset = viewportRow?.getBoundingClientRect().top ?? 0;

	router.get(
		editorUrl(projectId, filters),
		{},
		{
			only: ['keys', 'languages', 'project', 'filters', 'state', 'canCreate', 'editorContext', 'editorChange', 'modal'],
			reset: ['keys'],
			preserveScroll: true,
			preserveState: true,
			replace: true,
			onSuccess: () => {
				requestAnimationFrame(() => {
					const row = anchorId && document.querySelector(`#${CSS.escape(anchorId)}`);

					if (row) {
						window.scrollBy(0, row.getBoundingClientRect().top - offset);
					}
				});
			},
		},
	);
}

export function updateEditorWindow(page: Page) {
	const change = page.props.editorChange as EditorChange | null | undefined;

	if (!change) {
		return;
	}

	const { id, row, context, filters } = change;
	const keys = page.props.keys as EditorWindow;
	const project = page.props.project as Data.Projects.Project;

	if (context !== keys.context) {
		reloadEditorWindow(project.id, filters, id);

		return;
	}

	router.replace({
		preserveScroll: true,
		preserveState: true,
		preserveFlash: true,
		props: (props) => {
			const window = props.keys as EditorWindow;
			const data = window.data.filter((key) => key.id !== id);

			if (row && (window.nextCursor === null || id >= window.nextCursor)) {
				data.push(row);
				data.sort((a, b) => b.id - a.id);
			}

			return { ...props, keys: { ...window, data }, editorChange: null };
		},
	});
}
