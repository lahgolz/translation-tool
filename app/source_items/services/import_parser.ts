import {
	DOCUMENT_EXTENSIONS,
	extensionOf,
	IMPORT_LIMITS,
	ImportParseError,
	type ImportDocument,
	type ImportFileError,
	type ImportUpload,
	type ParsedImportFile,
	uploadBudgetError,
} from '../lib/import_files.ts';
import { readArchiveDocuments } from './import_archive.ts';
import { ImportEntryLimitError, parseDocumentBytes } from './import_document.ts';

export {
	IMPORT_LIMITS,
	type ImportFileError,
	type ImportUpload,
	type ParsedImportFile,
	type ImportFormat,
} from '../lib/import_files.ts';

function readLooseDocuments(uploads: ImportUpload[], errors: ImportFileError[]) {
	const documents: ImportDocument[] = [];

	for (const upload of uploads) {
		if (documents.some((document) => document.path === upload.name)) {
			errors.push({ file: upload.name, message: 'Another uploaded file has the same name.' });
		} else if (DOCUMENT_EXTENSIONS.has(extensionOf(upload.name))) {
			documents.push({ path: upload.name, bytes: upload.bytes, namespace: null });
		} else {
			errors.push({ file: upload.name, message: 'Only .json, .yaml, .yml, or one .zip file can be imported.' });
		}
	}

	return documents;
}

function parseDocuments(documents: ImportDocument[], errors: ImportFileError[]) {
	const files: ParsedImportFile[] = [];
	let entryCount = 0;

	for (const document of documents) {
		try {
			const file = parseDocumentBytes({
				path: document.path,
				bytes: document.bytes,
				detectedNamespace: document.namespace,
				remainingEntries: IMPORT_LIMITS.entries - entryCount,
			});
			entryCount += file.entries.size;

			files.push(file);
		} catch (error) {
			if (error instanceof ImportEntryLimitError) {
				return { files: [], errors: [{ file: null, message: error.message }] };
			}

			if (!(error instanceof ImportParseError)) {
				throw error;
			}

			errors.push({ file: document.path, message: error.message });
		}
	}

	return { files, errors };
}

export function parseImportUploads(uploads: ImportUpload[]) {
	const totalBytes = uploads.reduce((total, upload) => total + upload.bytes.length, 0);
	const budgetError = uploadBudgetError(uploads.length, totalBytes);

	if (budgetError) {
		return { files: [], errors: [{ file: null, message: budgetError }] };
	}

	const archive = uploads.find((upload) => extensionOf(upload.name) === 'zip');

	if (archive && uploads.length > 1) {
		return { files: [], errors: [{ file: null, message: 'Upload either one ZIP archive or loose JSON/YAML files.' }] };
	}

	if (archive) {
		try {
			return parseDocuments(readArchiveDocuments(archive.bytes), []);
		} catch (error) {
			if (!(error instanceof ImportParseError)) {
				throw error;
			}

			return { files: [], errors: [{ file: archive.name, message: error.message }] };
		}
	}

	const errors: ImportFileError[] = [];
	const documents = readLooseDocuments(uploads, errors);

	return parseDocuments(documents, errors);
}
