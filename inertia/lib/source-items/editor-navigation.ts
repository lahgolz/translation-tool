import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { urlFor } from '~/client';

export type ReviewDecision = Data.SourceItems.KeyTranslations['cells'][string]['reviewDecisions'][number];

type KeyPosition = Pick<Data.SourceItems.KeyTranslations, 'namespace' | 'keyName'>;

export type EditorWindow = {
	context: string;
	total: number;
	data: Data.SourceItems.KeyTranslations[];
	nextPosition: KeyPosition | null;
};
export type EditorChange = {
	context: string;
	total: number;
	filters: TranslationFilters;
	id: number;
	row: Data.SourceItems.KeyTranslations | null;
};

export const EDITOR_MUTATION_OPTIONS = {
	only: ['editorChange', 'filterOptions', 'modal'],
	preserveScroll: true,
	preserveState: true,
	replace: true,
};

export const EDITOR_WINDOW_PROPS = [
	'keys',
	'languages',
	'project',
	'filters',
	'filterOptions',
	'state',
	'canCreate',
	'editorContext',
	'editorChange',
	'modal',
];

const utf8 = new TextEncoder();

function compareKeyText(a: string, b: string) {
	if (a === b) {
		return 0;
	}

	const left = utf8.encode(a);
	const right = utf8.encode(b);
	const difference = left.subarray(0, right.length).findIndex((byte, index) => byte !== right[index]);

	return difference === -1 ? left.length - right.length : left[difference] - right[difference];
}

function compareKeyPositions(a: KeyPosition, b: KeyPosition) {
	return compareKeyText(a.namespace, b.namespace) || compareKeyText(a.keyName, b.keyName);
}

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

export function reloadEditorWindow(projectId: number, filters: TranslationFilters, onFailure: () => void) {
	const viewportRow = [...document.querySelectorAll<HTMLElement>('[data-editor-row]')].find(
		(row) => row.getBoundingClientRect().bottom > 0,
	);
	const anchorId = viewportRow?.id;
	const offset = viewportRow?.getBoundingClientRect().top ?? 0;

	router.get(
		editorUrl(projectId, filters),
		{},
		{
			only: EDITOR_WINDOW_PROPS,
			reset: ['keys'],
			preserveScroll: true,
			preserveState: true,
			replace: true,
			onError: onFailure,
			onHttpException: () => {
				onFailure();

				return false;
			},
			onNetworkError: () => {
				onFailure();

				return false;
			},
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

export function applyEditorChange(change: EditorChange, keys: EditorWindow) {
	const { id, row, context, total } = change;

	if (context !== keys.context) {
		return;
	}

	router.replace({
		preserveScroll: true,
		preserveState: true,
		preserveFlash: true,
		props: (props) => {
			const window = props.keys as EditorWindow;
			const data = window.data.filter((key) => key.id !== id);

			const boundary = window.nextPosition;

			if (row && (!boundary || compareKeyPositions(row, boundary) <= 0)) {
				data.push(row);
				data.sort(compareKeyPositions);
			}

			return {
				...props,
				keys: { ...window, data, total, nextPosition: data.length >= total ? null : boundary },
				editorChange: null,
			};
		},
	});
}

export function updateEditorWindow(page: Page) {
	const change = page.props.editorChange as EditorChange | null | undefined;

	if (!change) {
		return;
	}

	applyEditorChange(change, page.props.keys as EditorWindow);
}
