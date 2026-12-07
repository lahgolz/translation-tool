import type { InferInput } from '@vinejs/vine/types';

import type { exportTranslationsValidator } from '#source_items/validators/export';

import { urlFor } from '~/client';

const OBJECT_URL_REVOKE_DELAY_MS = 1000;

export type ExportSelection = InferInput<typeof exportTranslationsValidator>;

export async function downloadExport(slug: string, selection: ExportSelection) {
	const token = document.cookie
		.split(';')
		.map((cookie) => cookie.trim())
		.find((cookie) => cookie.startsWith('XSRF-TOKEN='))
		?.slice('XSRF-TOKEN='.length);
	const response = await fetch(urlFor('projects.export.store', { slug }), {
		method: 'POST',
		credentials: 'same-origin',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			...(token && { 'X-XSRF-TOKEN': token }),
		},
		body: JSON.stringify(selection),
	});

	if (!response.ok) {
		const body = (await response.json()) as { errors?: { field: string; message: string }[]; message?: string };
		const errors: Record<string, string> = body.errors?.length
			? Object.fromEntries(body.errors.map((error) => [error.field.split('.', 1)[0], error.message]))
			: { download: body.message ?? 'Could not export translations.' };

		return errors;
	}

	const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1];

	if (!filename) {
		throw new Error('Your session may have expired. Reload the page and try again.');
	}

	const objectUrl = URL.createObjectURL(await response.blob());
	const anchor = document.createElement('a');

	anchor.href = objectUrl;
	anchor.download = filename;

	document.body.append(anchor);

	anchor.click();
	anchor.remove();

	setTimeout(() => URL.revokeObjectURL(objectUrl), OBJECT_URL_REVOKE_DELAY_MS);

	return {} as Record<string, string>;
}
