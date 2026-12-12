import { EditorRejection } from './editor_rejection.ts';

export function assertEditorSource(current: string, expected: string | undefined) {
	if (expected !== undefined && current !== expected) {
		throw new EditorRejection('The project’s default language changed. Reopen the editor before submitting again.');
	}
}
