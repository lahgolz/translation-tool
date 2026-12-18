import { EditorRejection } from './editor_rejection.ts';

export const TRANSLATION_TEXT_LIMIT = 100_000;

export function assertSourceTextLength(texts: string[]) {
	if (texts.some((text) => text.length > TRANSLATION_TEXT_LIMIT)) {
		throw new EditorRejection(`Source text cannot exceed ${TRANSLATION_TEXT_LIMIT} characters.`);
	}
}
