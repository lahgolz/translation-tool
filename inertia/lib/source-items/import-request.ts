import { urlFor } from '~/client';

import { fieldErrors, postFileRequest, readJsonResponse } from './file-request';
import {
	parseImportSummary,
	parsePreview,
	parseStalePreview,
	type ImportDecision,
	type ImportMode,
	type ImportPreview,
} from './import-response';

const HTTP_CONFLICT = 409;
const INVALID_RESPONSE = 'The server returned an unexpected import response. Try again.';
export type { ImportPreview, ImportMode, ImportCounts, ImportPreviewRow, ImportDecision } from './import-response';

export interface ImportSettings {
	mode: ImportMode;
	mappings?: { file: string; language: string | null; namespace: string }[];
	decisions?: { entry: string; decision: ImportDecision }[];
	reviewToken?: string;
}

export type ImportRequestError = { kind: 'error'; message: string };

type PreviewResult = { kind: 'preview'; preview: ImportPreview };
type ApplyResult = { kind: 'applied' } | { kind: 'stale'; message: string; preview: ImportPreview };

export type ImportResult = PreviewResult | ApplyResult;

async function send({
	url,
	files,
	settings,
	token,
}: {
	url: string;
	files: File[];
	settings: ImportSettings;
	token?: string;
}) {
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
	const { response, data } = await send({ url: urlFor('projects.import.preview', { projectId }), files, settings });

	const preview = response.ok ? await parsePreview(data) : null;

	return preview ? { kind: 'preview', preview } : requestError(response, data);
}

export async function applyImport({
	projectId,
	files,
	settings,
	token,
}: {
	projectId: number;
	files: File[];
	settings: ImportSettings;
	token: string;
}): Promise<ApplyResult | ImportRequestError> {
	const { response, data } = await send({
		url: urlFor('projects.import.store', { projectId }),
		files,
		settings,
		token,
	});

	if (response.ok && (await parseImportSummary(data))) {
		return { kind: 'applied' };
	}

	if (response.status === HTTP_CONFLICT) {
		const stale = await parseStalePreview(data);
		if (stale) {
			return { kind: 'stale', message: stale.message, preview: stale.preview };
		}
	}

	return requestError(response, data);
}
