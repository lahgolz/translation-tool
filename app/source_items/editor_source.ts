export function assertEditorSource(current: string, expected: string | undefined) {
	if (expected !== undefined && current !== expected) {
		throw new Error('The project’s default language changed. Reopen the editor before submitting again.');
	}
}
