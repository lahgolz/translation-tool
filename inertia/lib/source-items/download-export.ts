import type { Registry } from '#generated/registry/schema';
import type { ExportFormatOption } from '#source_items/lib/translation_file_format';

import { urlFor } from '~/client';

import { fieldErrors, postFileRequest, readJsonResponse } from './file-request';

const OBJECT_URL_REVOKE_DELAY_MS = 1000;

export type ExportSelection = Registry['projects.export.store']['types']['body'];

export async function downloadExport({
	projectId,
	selection,
	format,
	archiveMediaType,
}: {
	projectId: number;
	selection: ExportSelection;
	format: ExportFormatOption;
	archiveMediaType: string;
}) {
	const response = await postFileRequest(urlFor('projects.export.store', { projectId }), JSON.stringify(selection));

	if (!response.ok) {
		const body = await readJsonResponse(response);
		const errors = fieldErrors(body);

		return Object.keys(errors).length > 0
			? errors
			: { download: typeof body?.message === 'string' ? body.message : 'Could not export translations.' };
	}

	const filename = response.headers.get('Content-Disposition')?.match(/^attachment; filename="([^"]+)"$/i)?.[1];
	const contentType = response.headers.get('Content-Type')?.split(';', 1)[0].trim();
	const matchesFormat = contentType === format.mediaType && filename?.endsWith(`.${format.extension}`);

	if (!filename || (contentType !== archiveMediaType && !matchesFormat)) {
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
