import { Unzip, UnzipInflate, unzipSync } from 'fflate';
import { createHash } from 'node:crypto';
import { isAlias, isMap, isScalar, isSeq, type Node, parseDocument } from 'yaml';

import { namespaceFolder } from '../utils.ts';

const MIB = 1024 * 1024;
const ZIP_CHUNK_BYTES = 1024;

export const IMPORT_LIMITS = {
	uploadBytes: 10 * MIB,
	expandedBytes: 20 * MIB,
	files: 100,
	entries: 10_000,
	depth: 50,
	valueLength: 100_000,
	keyNameLength: 200,
	namespaceLength: 120,
};

const ALLOWED_YAML_TAGS = new Set(['tag:yaml.org,2002:str', 'tag:yaml.org,2002:map']);
const DOCUMENT_EXTENSIONS = { json: 'json', yaml: 'yaml', yml: 'yaml' } as const;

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

type Tree = Map<string, Tree | string>;

class ImportParseError extends Error {}

class ImportEntryLimitError extends ImportParseError {
	constructor() {
		super(`Imports are limited to ${IMPORT_LIMITS.entries} translation entries.`);
	}
}

function fail(message: string): never {
	throw new ImportParseError(message);
}

function extensionOf(name: string) {
	const index = name.lastIndexOf('.');

	return index > 0 ? name.slice(index + 1).toLowerCase() : '';
}

function basenameWithoutExtension(name: string) {
	return name.slice(0, name.lastIndexOf('.'));
}

class JsonReader {
	private index = 0;

	constructor(private text: string) {}

	read(): Tree {
		this.skipWhitespace();

		if (this.text[this.index] !== '{') {
			fail('The file must contain a JSON object at the top level.');
		}

		const tree = this.readObject(1, '');

		this.skipWhitespace();

		if (this.index < this.text.length) {
			fail('Unexpected content after the JSON object.');
		}

		return tree;
	}

	private readObject(depth: number, path: string): Tree {
		if (depth > IMPORT_LIMITS.depth) {
			fail(`Nesting is deeper than ${IMPORT_LIMITS.depth} levels.`);
		}

		const tree: Tree = new Map();

		this.index += 1;
		this.skipWhitespace();

		if (this.text[this.index] === '}') {
			this.index += 1;

			return tree;
		}

		for (;;) {
			this.skipWhitespace();

			if (this.text[this.index] !== '"') {
				fail('Malformed JSON: expected a property name.');
			}

			const key = this.readString();
			const childPath = path ? `${path} → ${key}` : key;

			if (tree.has(key)) {
				fail(`"${childPath}" is defined more than once.`);
			}

			this.skipWhitespace();

			if (this.text[this.index] !== ':') {
				fail('Malformed JSON: expected ":".');
			}

			this.index += 1;
			this.skipWhitespace();

			const character = this.text[this.index];

			if (character === '"') {
				tree.set(key, this.readString());
			} else if (character === '{') {
				tree.set(key, this.readObject(depth + 1, childPath));
			} else if (character === '[') {
				fail(`"${childPath}" is an array. Only strings and objects are supported.`);
			} else if (this.index >= this.text.length) {
				fail('Malformed JSON: unexpected end of file.');
			} else {
				fail(`"${childPath}" must be a string.`);
			}

			this.skipWhitespace();

			if (this.text[this.index] === ',') {
				this.index += 1;
				continue;
			}

			if (this.text[this.index] === '}') {
				this.index += 1;

				return tree;
			}

			fail('Malformed JSON: expected "," or "}".');
		}
	}

	private readString(): string {
		const start = this.index;

		this.index += 1;

		while (this.index < this.text.length) {
			const code = this.text.charCodeAt(this.index);

			if (code === 0x22) {
				this.index += 1;

				try {
					return JSON.parse(this.text.slice(start, this.index)) as string;
				} catch {
					fail('Malformed JSON: invalid string escape.');
				}
			}

			if (code < 0x20) {
				fail('Malformed JSON: control character in string.');
			}

			this.index += code === 0x5c ? 2 : 1;
		}

		return fail('Malformed JSON: unterminated string.');
	}

	private skipWhitespace() {
		while (/[ \t\n\r]/.test(this.text[this.index] ?? '')) {
			this.index += 1;
		}
	}
}

function checkYamlNode(node: unknown, path: string) {
	if (isAlias(node)) {
		fail(`"${path}" uses a YAML alias. Aliases are not supported.`);
	}

	const tag = (node as Node | null)?.tag;

	if (tag && !ALLOWED_YAML_TAGS.has(tag)) {
		fail(`"${path}" uses the custom tag ${tag}. Custom tags are not supported.`);
	}
}

function readYamlMap(node: unknown, depth: number, path: string): Tree {
	if (depth > IMPORT_LIMITS.depth) {
		fail(`Nesting is deeper than ${IMPORT_LIMITS.depth} levels.`);
	}

	if (!isMap(node)) {
		fail('The file must contain a YAML mapping at the top level.');
	}

	const tree: Tree = new Map();

	for (const pair of node.items) {
		checkYamlNode(pair.key, path || '(root)');

		if (!isScalar(pair.key) || typeof pair.key.value !== 'string') {
			fail(`Keys under "${path || '(root)'}" must be strings.`);
		}

		const key = pair.key.value;
		const childPath = path ? `${path} → ${key}` : key;

		checkYamlNode(pair.value, childPath);

		if (tree.has(key)) {
			fail(`"${childPath}" is defined more than once.`);
		}

		if (isMap(pair.value)) {
			tree.set(key, readYamlMap(pair.value, depth + 1, childPath));
		} else if (isSeq(pair.value)) {
			fail(`"${childPath}" is a list. Only strings and mappings are supported.`);
		} else if (isScalar(pair.value) && typeof pair.value.value === 'string') {
			tree.set(key, pair.value.value);
		} else {
			fail(`"${childPath}" must be a string.`);
		}
	}

	return tree;
}

function readYaml(text: string): Tree {
	const document = parseDocument(text, { uniqueKeys: false, merge: false, prettyErrors: false });
	const error = document.errors.at(0);

	if (error) {
		fail(
			error.code === 'MULTIPLE_DOCS'
				? 'The file must contain a single YAML document.'
				: `Malformed YAML: ${error.message.split('\n')[0]}`,
		);
	}

	checkYamlNode(document.contents, '(root)');

	return readYamlMap(document.contents, 1, '');
}

function validateKeyName(name: string) {
	if (name.length === 0 || name.length > IMPORT_LIMITS.keyNameLength) {
		fail(`Key "${name}" must be between 1 and ${IMPORT_LIMITS.keyNameLength} characters.`);
	}

	if (name.trim() !== name) {
		fail(`Key "${name}" has leading or trailing whitespace.`);
	}
}

function flatten(tree: Tree, remainingEntries: number) {
	const entries = new Map<string, string>();

	const visit = (node: Tree, prefix: string) => {
		for (const [key, value] of node) {
			if (key.length === 0) {
				fail('Keys cannot contain an empty property name.');
			}

			const name = prefix ? `${prefix}.${key}` : key;

			if (typeof value === 'string') {
				validateKeyName(name);

				if (entries.has(name)) {
					fail(`Key "${name}" is defined more than once after flattening.`);
				}

				if (value.length > IMPORT_LIMITS.valueLength) {
					fail(`The value of "${name}" is longer than ${IMPORT_LIMITS.valueLength} characters.`);
				}

				if (entries.size >= remainingEntries) {
					throw new ImportEntryLimitError();
				}

				entries.set(name, value);
			} else if (value.size === 0) {
				fail(`"${name}" is an empty object.`);
			} else {
				visit(value, name);
			}
		}
	};

	if (tree.size === 0) {
		fail('The file contains no translations.');
	}

	visit(tree, '');

	return entries;
}

function parseDocumentBytes(
	path: string,
	bytes: Uint8Array,
	detectedNamespace: string | null,
	remainingEntries: number,
): ParsedImportFile {
	const name = path.slice(path.lastIndexOf('/') + 1);
	const format = DOCUMENT_EXTENSIONS[extensionOf(name) as keyof typeof DOCUMENT_EXTENSIONS];
	let text: string;

	try {
		text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		fail('The file is not valid UTF-8 text.');
	}

	const tree = format === 'json' ? new JsonReader(text).read() : readYaml(text);

	return {
		path,
		format,
		structure: [...tree.values()].some((value) => typeof value !== 'string') ? 'nested' : 'flat',
		detectedLanguage: basenameWithoutExtension(name),
		detectedNamespace,
		entries: flatten(tree, remainingEntries),
		digest: createHash('sha256').update(bytes).digest('hex'),
	};
}

function decodeNamespaceFolder(folder: string) {
	if (!/^(?:[A-Za-z0-9_-]|%[0-9A-F]{2})+$/.test(folder)) {
		fail(`Folder "${folder}" is not an exported namespace folder.`);
	}

	const bytes = Buffer.from(
		folder.replace(/%([0-9A-F]{2})|./g, (match, hex: string | undefined) =>
			hex ? String.fromCharCode(Number.parseInt(hex, 16)) : match,
		),
		'latin1',
	);
	let namespace: string;

	try {
		namespace = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		fail(`Folder "${folder}" is not an exported namespace folder.`);
	}

	if (namespaceFolder(namespace) !== folder) {
		fail(`Folder "${folder}" is not an exported namespace folder.`);
	}

	return namespace;
}

function hasControlCharacter(value: string) {
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);

		if (code < 0x20 || code === 0x7f) {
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
	if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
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

		if (!(extension in DOCUMENT_EXTENSIONS) || segments.length > 2) {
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

			if (final) {
				pending.delete(file.name);
				entries.push({ name: file.name, bytes: Buffer.concat(chunks) });
			}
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

		if (JSON.stringify(directory.toSorted()) !== JSON.stringify(paths.toSorted())) {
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

export function parseImportUploads(uploads: ImportUpload[]) {
	const files: ParsedImportFile[] = [];
	const errors: ImportFileError[] = [];
	const totalBytes = uploads.reduce((total, upload) => total + upload.bytes.length, 0);
	const archives = uploads.filter((upload) => extensionOf(upload.name) === 'zip');

	if (uploads.length === 0) {
		return { files, errors: [{ file: null, message: 'Choose at least one file to import.' }] };
	}

	if (totalBytes > IMPORT_LIMITS.uploadBytes) {
		return {
			files,
			errors: [{ file: null, message: `Uploads must total ${IMPORT_LIMITS.uploadBytes / MIB} MiB or less.` }],
		};
	}

	if (archives.length > 0 && uploads.length > 1) {
		return { files, errors: [{ file: null, message: 'Upload either one ZIP archive or loose JSON/YAML files.' }] };
	}

	if (uploads.length > IMPORT_LIMITS.files) {
		return { files, errors: [{ file: null, message: `Upload at most ${IMPORT_LIMITS.files} files.` }] };
	}

	const documents: { path: string; bytes: Uint8Array; namespace: string | null }[] = [];
	const archive = archives.at(0);

	if (archive) {
		try {
			for (const entry of readZipEntries(archive.bytes)) {
				const segments = entry.name.split('/');

				documents.push({
					path: entry.name,
					bytes: entry.bytes,
					namespace: segments.length === 2 ? decodeNamespaceFolder(segments[0]) : '',
				});
			}
		} catch (error) {
			if (!(error instanceof ImportParseError)) {
				throw error;
			}

			return { files, errors: [{ file: archive.name, message: error.message }] };
		}
	} else {
		let expanded = 0;

		for (const upload of uploads) {
			expanded += upload.bytes.length;

			if (documents.some((document) => document.path === upload.name)) {
				errors.push({ file: upload.name, message: 'Another uploaded file has the same name.' });
			} else if (!(extensionOf(upload.name) in DOCUMENT_EXTENSIONS)) {
				errors.push({ file: upload.name, message: 'Only .json, .yaml, .yml, or one .zip file can be imported.' });
			} else {
				documents.push({ path: upload.name, bytes: upload.bytes, namespace: null });
			}
		}

		if (expanded > IMPORT_LIMITS.expandedBytes) {
			return { files: [], errors: [{ file: null, message: 'The upload is too large.' }] };
		}
	}

	let entryCount = 0;

	for (const document of documents) {
		try {
			const file = parseDocumentBytes(
				document.path,
				document.bytes,
				document.namespace,
				IMPORT_LIMITS.entries - entryCount,
			);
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
