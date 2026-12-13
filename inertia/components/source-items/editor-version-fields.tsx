import type { EditorVersion } from '#source_items/lib/editor_version';

export function EditorVersionFields({ version }: { version: EditorVersion }) {
	return (
		<>
			<input type="hidden" name="expectedDefaultLanguage" value={version.expectedDefaultLanguage} />
			<input type="hidden" name="expectedValue" value={version.expectedValue} />
			<input type="hidden" name="expectedSource" value={version.expectedSource} />
		</>
	);
}
