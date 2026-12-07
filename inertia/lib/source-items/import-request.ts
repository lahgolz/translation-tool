import type { ImportDecision, ImportMode, ImportPreview, ImportSummary } from '#source_items/types';

import { urlFor } from '~/client';

const HTTP_CONFLICT = 409;

export interface ImportSettings {
	mode: ImportMode;
	mappings?: { file: string; language: string | null; namespace: string }[];
	decisions?: { entry: string; decision: ImportDecision }[];
}

export type ImportResponse =
	| { kind: 'preview'; preview: ImportPreview }
	| { kind: 'applied'; summary: ImportSummary }
	| { kind: 'stale'; message: string; preview: ImportPreview }
	| { kind: 'error'; message: string };

async function send(url: string, files: File[], settings: ImportSettings, token?: string) {
	const xsrf = document.cookie
		.split(';')
		.map((cookie) => cookie.trim())
		.find((cookie) => cookie.startsWith('XSRF-TOKEN='))
		?.slice('XSRF-TOKEN='.length);
	const body = new FormData();

	for (const file of files) {
		body.append('files[]', file);
	}

	body.append('settings', JSON.stringify(settings));

	if (token) {
		body.append('token', token);
	}

	const response = await fetch(url, {
		method: 'POST',
		credentials: 'same-origin',
		headers: { Accept: 'application/json', ...(xsrf && { 'X-XSRF-TOKEN': xsrf }) },
		body,
	});

	try {
		const data = (await response.json()) as {
			message?: string;
			errors?: { message: string }[];
			preview?: ImportPreview;
		} | null;

		return { response, data };
	} catch {
		return { response, data: null };
	}
}

function errorMessage(data: { message?: string; errors?: { message: string }[] } | null) {
	return data?.errors?.[0]?.message ?? data?.message ?? 'Something went wrong. Check your connection and try again.';
}

export async function previewImport(slug: string, files: File[], settings: ImportSettings): Promise<ImportResponse> {
	const { response, data } = await send(urlFor('projects.import.preview', { slug }), files, settings);

	return response.ok
		? { kind: 'preview', preview: data as ImportPreview }
		: { kind: 'error', message: errorMessage(data) };
}

export async function applyImport(
	slug: string,
	files: File[],
	settings: ImportSettings,
	token: string,
): Promise<ImportResponse> {
	const { response, data } = await send(urlFor('projects.import.store', { slug }), files, settings, token);

	if (response.ok) {
		return { kind: 'applied', summary: data as unknown as ImportSummary };
	}

	if (response.status === HTTP_CONFLICT && data?.preview) {
		return { kind: 'stale', message: errorMessage(data), preview: data.preview };
	}

	return { kind: 'error', message: errorMessage(data) };
}
