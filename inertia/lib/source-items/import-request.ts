import type { Registry } from '#generated/registry/schema';

import { urlFor } from '~/client';

import { asRecord, fieldErrors, postFileRequest, readJsonResponse } from './file-request';

const HTTP_CONFLICT = 409;
const INVALID_RESPONSE = 'The server returned an unexpected import response. Try again.';
const COUNT_FIELDS = [
	'keysCreated',
	'valuesCreated',
	'valuesUpdated',
	'unchanged',
	'skipped',
	'conflicts',
	'invalidations',
] as const satisfies readonly (keyof ImportPreview['counts'])[];

export type ImportPreview = Registry['projects.import.preview']['types']['response'];
export type ImportMode = ImportPreview['mode'];
export type ImportCounts = ImportPreview['counts'];
export type ImportPreviewRow = ImportPreview['rows'][number];
export type ImportDecision = NonNullable<ImportPreviewRow['decision']>;

export interface ImportSettings {
	mode: ImportMode;
	mappings?: { file: string; language: string | null; namespace: string }[];
	decisions?: { entry: string; decision: ImportDecision }[];
}

export type ImportRequestError = { kind: 'error'; message: string };

type PreviewResult = { kind: 'preview'; preview: ImportPreview };
type ApplyResult = { kind: 'applied' } | { kind: 'stale'; message: string; preview: ImportPreview };

export type ImportResult = PreviewResult | ApplyResult;

const FINAL_STATES = new Set<unknown>(['translated', 'untranslated']);
const DECISIONS = new Set<unknown>([null, 'skip', 'overwrite']);

function isCount(value: unknown) {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function hasCounts(value: unknown) {
	const counts = asRecord(value);

	return counts !== null && COUNT_FIELDS.every((field) => isCount(counts[field]));
}

function isTextOrNull(value: unknown) {
	return value === null || typeof value === 'string';
}

function isPreviewFile(value: unknown) {
	const file = asRecord(value);

	return (
		file !== null &&
		typeof file.path === 'string' &&
		(file.format === 'json' || file.format === 'yaml') &&
		(file.structure === 'flat' || file.structure === 'nested') &&
		isCount(file.entries) &&
		typeof file.detectedLanguage === 'string' &&
		isTextOrNull(file.detectedNamespace) &&
		isTextOrNull(file.language) &&
		typeof file.namespace === 'string'
	);
}

function isInvalidation(value: unknown) {
	const row = asRecord(value);

	return (
		typeof row?.language === 'string' &&
		typeof row.state === 'string' &&
		(row.finalState === undefined || FINAL_STATES.has(row.finalState))
	);
}

function isPreviewRow(value: unknown) {
	const row = asRecord(value);

	return (
		row !== null &&
		typeof row.id === 'string' &&
		typeof row.file === 'string' &&
		typeof row.namespace === 'string' &&
		typeof row.keyName === 'string' &&
		typeof row.language === 'string' &&
		typeof row.isSource === 'boolean' &&
		typeof row.newKey === 'boolean' &&
		['create', 'update', 'unchanged', 'skip', 'conflict'].some((outcome) => outcome === row.outcome) &&
		(row.conflict === null ||
			['source_changed', 'reviewed_changed', 'inactive'].some((conflict) => conflict === row.conflict)) &&
		DECISIONS.has(row.decision) &&
		isTextOrNull(row.before) &&
		typeof row.after === 'string' &&
		isTextOrNull(row.stateBefore) &&
		isTextOrNull(row.reason) &&
		Array.isArray(row.invalidates) &&
		row.invalidates.every(isInvalidation)
	);
}

function isPreviewError(value: unknown) {
	const error = asRecord(value);

	return error !== null && isTextOrNull(error.file) && typeof error.message === 'string';
}

function isPreview(value: unknown): value is ImportPreview {
	const preview = asRecord(value);

	return (
		preview !== null &&
		['create_only', 'update_existing', 'upsert'].some((mode) => mode === preview.mode) &&
		isTextOrNull(preview.token) &&
		hasCounts(preview.counts) &&
		Array.isArray(preview.files) &&
		preview.files.every(isPreviewFile) &&
		Array.isArray(preview.rows) &&
		preview.rows.every(isPreviewRow) &&
		Array.isArray(preview.warnings) &&
		preview.warnings.every((warning: unknown) => typeof warning === 'string') &&
		Array.isArray(preview.errors) &&
		preview.errors.every(isPreviewError)
	);
}

async function send(url: string, files: File[], settings: ImportSettings, token?: string) {
	const body = new FormData();

	for (const file of files) {
		body.append('files[]', file);
	}

	body.append('settings', JSON.stringify(settings));

	if (token) {
		body.append('token', token);
	}

	const response = await postFileRequest(url, body);

	return { response, data: await readJsonResponse(response) };
}

function requestError(response: Response, data: Record<string, unknown> | null): ImportRequestError {
	const errors = Object.values(fieldErrors(data));
	const fallback = response.ok ? INVALID_RESPONSE : 'Could not import translations. Try again.';
	const message = typeof data?.message === 'string' ? data.message : fallback;

	return { kind: 'error', message: errors.length > 0 ? errors[0] : message };
}

export async function previewImport(
	projectId: number,
	files: File[],
	settings: ImportSettings,
): Promise<PreviewResult | ImportRequestError> {
	const { response, data } = await send(urlFor('projects.import.preview', { projectId }), files, settings);

	return response.ok && isPreview(data) ? { kind: 'preview', preview: data } : requestError(response, data);
}

export async function applyImport(
	projectId: number,
	files: File[],
	settings: ImportSettings,
	token: string,
): Promise<ApplyResult | ImportRequestError> {
	const { response, data } = await send(urlFor('projects.import.store', { projectId }), files, settings, token);

	if (response.ok && isCount(data?.importEventId) && hasCounts(data?.counts)) {
		return { kind: 'applied' };
	}

	if (response.status === HTTP_CONFLICT && isPreview(data?.preview) && typeof data.message === 'string') {
		return { kind: 'stale', message: data.message, preview: data.preview };
	}

	return requestError(response, data);
}
