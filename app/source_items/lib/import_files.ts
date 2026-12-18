import { TRANSLATION_TEXT_LIMIT } from './source_text.ts';
import { TRANSLATION_FILE_DEPTH_LIMIT } from './translation_file_format.ts';

export const MIB = 1_048_576;

// oxlint-disable no-magic-numbers -- Named limits are shared with the import preview.
export const IMPORT_LIMITS = {
	uploadBytes: 10 * MIB,
	expandedBytes: 20 * MIB,
	files: 100,
	entries: 10_000,
	depth: TRANSLATION_FILE_DEPTH_LIMIT,
	valueLength: TRANSLATION_TEXT_LIMIT,
	keyNameLength: 200,
	namespaceLength: 120,
};
// oxlint-enable no-magic-numbers

export const DOCUMENT_EXTENSIONS = new Map<string, ImportFormat>([
	['json', 'json'],
	['yaml', 'yaml'],
	['yml', 'yaml'],
]);

export type ImportFormat = 'json' | 'yaml';

export interface ImportUpload {
	name: string;
	bytes: Uint8Array;
}

export interface ParsedImportFile {
	path: string;
	format: ImportFormat;
	structure: 'flat' | 'nested';
	detectedLanguage: string;
	detectedNamespace: string | null;
	entries: Map<string, string>;
	digest: string;
}

export interface ImportFileError {
	file: string | null;
	message: string;
}

export class ImportParseError extends Error {}

export function fail(message: string): never {
	throw new ImportParseError(message);
}

export function extensionOf(name: string) {
	const index = name.lastIndexOf('.');

	return index > 0 ? name.slice(index + 1).toLowerCase() : '';
}

export interface ImportDocument {
	path: string;
	bytes: Uint8Array;
	namespace: string | null;
}

export function uploadBudgetError(fileCount: number, totalBytes: number) {
	if (fileCount === 0) {
		return 'Choose at least one file to import.';
	}

	if (totalBytes > IMPORT_LIMITS.uploadBytes) {
		return `Uploads must total ${IMPORT_LIMITS.uploadBytes / MIB} MiB or less.`;
	}

	if (fileCount > IMPORT_LIMITS.files) {
		return `Upload at most ${IMPORT_LIMITS.files} files.`;
	}

	return null;
}
