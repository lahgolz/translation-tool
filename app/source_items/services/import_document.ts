import { createHash } from 'node:crypto';
import { isAlias, isMap, isScalar, isSeq, type Node, parseDocument } from 'yaml';

import {
	DOCUMENT_EXTENSIONS,
	extensionOf,
	fail,
	IMPORT_LIMITS,
	ImportParseError,
	type ParsedImportFile,
} from '../lib/import_files.ts';

const ESCAPE_LENGTH = 2;
const ALLOWED_YAML_TAGS = new Set(['tag:yaml.org,2002:str', 'tag:yaml.org,2002:map']);
type Tree = Map<string, Tree | string>;

export class ImportEntryLimitError extends ImportParseError {
	constructor() {
		super(`Imports are limited to ${IMPORT_LIMITS.entries} translation entries.`);
	}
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

			tree.set(key, this.readValue(depth, childPath));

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

	private readValue(depth: number, path: string): Tree | string {
		const character = this.text[this.index];

		if (character === '"') {
			return this.readString();
		}

		if (character === '{') {
			return this.readObject(depth + 1, path);
		}

		if (character === '[') {
			fail(`"${path}" is an array. Only strings and objects are supported.`);
		}

		if (this.index >= this.text.length) {
			fail('Malformed JSON: unexpected end of file.');
		}

		return fail(`"${path}" must be a string.`);
	}

	private readString(): string {
		const start = this.index;

		this.index += 1;

		while (this.index < this.text.length) {
			const character = this.text[this.index];

			if (character === '"') {
				this.index += 1;

				try {
					return JSON.parse(this.text.slice(start, this.index)) as string;
				} catch {
					fail('Malformed JSON: invalid string escape.');
				}
			}

			if (character < ' ') {
				fail('Malformed JSON: control character in string.');
			}

			this.index += character === '\\' ? ESCAPE_LENGTH : 1;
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
				: `Malformed YAML: ${error.message.split('\n', 1)[0]}`,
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

	const addEntry = (name: string, value: string) => {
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
	};

	const visit = (node: Tree, prefix: string) => {
		for (const [key, value] of node) {
			if (key.length === 0) {
				fail('Keys cannot contain an empty property name.');
			}

			const name = prefix ? `${prefix}.${key}` : key;

			if (typeof value === 'string') {
				addEntry(name, value);
				continue;
			}

			if (value.size === 0) {
				fail(`"${name}" is an empty object.`);
			}

			visit(value, name);
		}
	};

	if (tree.size === 0) {
		fail('The file contains no translations.');
	}

	visit(tree, '');

	return entries;
}

export function parseDocumentBytes({
	path,
	bytes,
	detectedNamespace,
	remainingEntries,
}: {
	path: string;
	bytes: Uint8Array;
	detectedNamespace: string | null;
	remainingEntries: number;
}): ParsedImportFile {
	const name = path.slice(path.lastIndexOf('/') + 1);
	const format = DOCUMENT_EXTENSIONS.get(extensionOf(name));

	if (!format) {
		fail('Only .json, .yaml, or .yml documents are supported.');
	}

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
		structure: tree.values().some((value) => typeof value !== 'string') ? 'nested' : 'flat',
		detectedLanguage: basenameWithoutExtension(name),
		detectedNamespace,
		entries: flatten(tree, remainingEntries),
		digest: createHash('sha256').update(bytes).digest('hex'),
	};
}
