import type { DiscussionPanelData } from '#source_items/services/discussion_service';

import { urlFor } from '~/client';

import type { EditorChange } from './editor-navigation';
import { fieldErrors, postFileRequest } from './file-request';

type RequestResult<T> = { success: true; data: T } | { success: false; message: string };

export async function loadDiscussion({
	projectId,
	itemId,
	languageCode,
	signal,
}: {
	projectId: number;
	itemId: number;
	languageCode: string | null;
	signal?: AbortSignal;
}): Promise<RequestResult<DiscussionPanelData>> {
	try {
		const path = urlFor(
			'projects.keys.discussions.index',
			{ projectId, id: itemId },
			{ qs: languageCode ? { languageCode } : {} },
		);
		const response = await fetch(path, { headers: { Accept: 'application/json' }, signal });

		if (response.ok) {
			return { success: true, data: (await response.json()) as DiscussionPanelData };
		}
	} catch {
		// Network and malformed responses use the same retryable error.
	}

	return { success: false, message: 'Could not load discussions. Try again.' };
}

export async function saveDiscussion(
	path: string,
	body: Record<string, unknown>,
): Promise<RequestResult<{ discussion: DiscussionPanelData; editorChange: EditorChange }>> {
	try {
		const response = await postFileRequest(path, JSON.stringify(body));
		const result = (await response.json()) as {
			discussion?: DiscussionPanelData;
			editorChange?: EditorChange;
			message?: string;
		};

		if (response.ok && result.discussion && result.editorChange) {
			return { success: true, data: { discussion: result.discussion, editorChange: result.editorChange } };
		}

		return {
			success: false,
			message: Object.values(fieldErrors(result)).at(0) ?? result.message ?? 'Could not save discussion.',
		};
	} catch {
		return { success: false, message: 'Could not save discussion. Try again.' };
	}
}
