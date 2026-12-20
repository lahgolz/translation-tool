import { Unzip, UnzipInflate, unzipSync } from 'fflate';

import {
	DOCUMENT_EXTENSIONS,
	extensionOf,
	fail,
	IMPORT_LIMITS,
	ImportParseError,
	MIB,
	type ImportDocument,
} from '../lib/import_files.ts';
import { namespaceFromFolder } from '../lib/translation_file_format.ts';
import { compareText } from '../lib/utils.ts';

const NAMESPACED_PATH_LENGTH = 2;
const ZIP_SIGNATURE = 'PK\u{3}\u{4}';
const ZIP_CHUNK_BYTES = 1024;

function hasControlCharacter(value: string) {
	for (const character of value) {
		if (character === '\u{7F}' || character < ' ') {
			return true;
		}
	}

	return false;
}

function checkEntryPath(name: string) {
	const segments = name.split('/');

	if (
		name.includes('\\') ||
		name.startsWith('/') ||
		/^[A-Za-z]:/.test(name) ||
		hasControlCharacter(name) ||
		segments.some((segment, index) => (segment === '' && index < segments.length - 1) || /^\.\.?$/.test(segment))
	) {
		fail(`Entry "${name}" has an unsafe path.`);
	}

	return segments;
}

function readZipEntries(bytes: Uint8Array) {
	if (String.fromCodePoint(...bytes.subarray(0, ZIP_SIGNATURE.length)) !== ZIP_SIGNATURE) {
		fail('The file is not a valid ZIP archive.');
	}

	const entries: { name: string; bytes: Uint8Array }[] = [];
	const names = new Set<string>();
	const pending = new Set<string>();
	const paths: string[] = [];
	let expanded = 0;

	const unzip = new Unzip((file) => {
		const segments = checkEntryPath(file.name);

		paths.push(file.name);

		if (file.name.endsWith('/')) {
			return;
		}

		if (names.has(file.name)) {
			fail(`Entry "${file.name}" appears more than once.`);
		}

		names.add(file.name);

		const extension = extensionOf(segments.at(-1) ?? '');

		if (extension === 'zip') {
			fail(`Entry "${file.name}" is a nested archive.`);
		}

		if (!DOCUMENT_EXTENSIONS.has(extension) || segments.length > NAMESPACED_PATH_LENGTH) {
			fail(`Entry "${file.name}" is not a supported layout. Use <language>.json or <namespace>/<language>.json.`);
		}

		if (names.size > IMPORT_LIMITS.files) {
			fail(`The archive contains more than ${IMPORT_LIMITS.files} files.`);
		}

		if (file.originalSize !== undefined && expanded + file.originalSize > IMPORT_LIMITS.expandedBytes) {
			fail(`The archive expands to more than ${IMPORT_LIMITS.expandedBytes / MIB} MiB.`);
		}

		const chunks: Uint8Array[] = [];

		pending.add(file.name);

		file.ondata = (error, chunk, final) => {
			expanded += error ? 0 : chunk.length;

			if (expanded > IMPORT_LIMITS.expandedBytes) {
				fail(`The archive expands to more than ${IMPORT_LIMITS.expandedBytes / MIB} MiB.`);
			}

			if (error) {
				fail(`Entry "${file.name}" could not be decompressed.`);
			}

			chunks.push(chunk);

			if (!final) {
				return;
			}

			pending.delete(file.name);
			entries.push({ name: file.name, bytes: Buffer.concat(chunks) });
		};

		try {
			file.start();
		} catch (error) {
			if (error instanceof ImportParseError) {
				throw error;
			}

			fail(`Entry "${file.name}" uses an unsupported compression method.`);
		}
	});

	unzip.register(UnzipInflate);

	try {
		for (let offset = 0; offset < bytes.length; offset += ZIP_CHUNK_BYTES) {
			unzip.push(bytes.subarray(offset, offset + ZIP_CHUNK_BYTES), offset + ZIP_CHUNK_BYTES >= bytes.length);
		}

		const directory: string[] = [];

		unzipSync(bytes, {
			filter: (file) => {
				directory.push(file.name);

				return false;
			},
		});

		if (JSON.stringify(directory.toSorted(compareText)) !== JSON.stringify(paths.toSorted(compareText))) {
			fail('The ZIP archive directory does not match its files.');
		}
	} catch (error) {
		if (error instanceof ImportParseError) {
			throw error;
		}

		fail('The ZIP archive is malformed.');
	}

	if (pending.size > 0) {
		fail('The ZIP archive is truncated.');
	}

	if (entries.length === 0) {
		fail('The ZIP archive contains no translation files.');
	}

	return entries;
}

export function readArchiveDocuments(bytes: Uint8Array): ImportDocument[] {
	return readZipEntries(bytes).map((entry) => {
		const segments = entry.name.split('/');
		const namespace = segments.length === NAMESPACED_PATH_LENGTH ? namespaceFromFolder(segments[0]) : '';

		if (namespace === null) {
			fail(`Folder "${segments[0]}" is not an exported namespace folder.`);
		}

		return { path: entry.name, bytes: entry.bytes, namespace };
	});
}
