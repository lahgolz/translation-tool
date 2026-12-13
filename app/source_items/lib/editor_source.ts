import { EditorRejection } from './editor_rejection.ts';
import type { EditorVersion } from './editor_version.ts';

export function assertEditorSource(current: string, expected: string | undefined) {
	if (expected !== undefined && current !== expected) {
		throw new EditorRejection('The project’s default language changed. Reopen the editor before submitting again.');
	}
}

export function requireEditorVersion(current: string, version: Partial<EditorVersion>) {
	const { expectedDefaultLanguage, expectedValue, expectedSource } = version;

	assertEditorSource(current, expectedDefaultLanguage);

	if (!expectedDefaultLanguage || !expectedValue || !expectedSource) {
		throw new EditorRejection('This form needs the latest editor values. Load them before submitting again.');
	}

	return { expectedDefaultLanguage, expectedValue, expectedSource };
}
