import { stringify } from 'yaml';

import { compareKeyText } from './key_order.ts';

const HEX_RADIX = 16;
const HEX_BYTE_LENGTH = 2;
const JSON_INDENT = 2;

type Dictionary = { [key: string]: string | Dictionary | undefined };
type DictionaryPath = { segments: string[]; text: string };

function orderedDictionary(): Dictionary {
	return new Proxy<Dictionary>(Object.create(null), {
		ownKeys: (dictionary) => Object.keys(dictionary).toSorted(compareKeyText),
	});
}

export function namespaceFolder(namespace: string) {
	return Array.from(Buffer.from(namespace), (byte) => {
		const character = String.fromCodePoint(byte);

		return /[A-Za-z0-9_-]/.test(character)
			? character
			: `%${byte.toString(HEX_RADIX).toUpperCase().padStart(HEX_BYTE_LENGTH, '0')}`;
	}).join('');
}

export const TRANSLATION_FILE_DEPTH_LIMIT = 50;

export class InvalidStructuredKey extends Error {}

export function namespaceFromFolder(folder: string) {
	if (!/^(?:[A-Za-z0-9_-]|%[0-9A-F]{2})+$/.test(folder)) {
		return null;
	}

	const bytes = Buffer.from(
		folder.replaceAll(/%([0-9A-F]{2})|./g, (match, hex: string | undefined) =>
			hex ? String.fromCodePoint(Number.parseInt(hex, HEX_RADIX)) : match,
		),
		'latin1',
	);

	try {
		const namespace = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

		return namespaceFolder(namespace) === folder ? namespace : null;
	} catch {
		return null;
	}
}

function findFlatPrefixes(paths: Map<string, DictionaryPath>, namespace: string, language: string) {
	const flatPrefixes = new Set<string>();

	for (const [name, { segments }] of paths) {
		if (segments.includes('')) {
			throw new InvalidStructuredKey(
				`Key "${name}" has an empty path segment in namespace "${namespace || '(none)'}", language ${language}. Use flat output.`,
			);
		}

		for (let index = 1; index < segments.length; index += 1) {
			const prefix = segments.slice(0, index).join('.');

			if (paths.has(prefix)) {
				flatPrefixes.add(prefix);
			}
		}
	}

	return flatPrefixes;
}

export function dictionaryFor({
	entries,
	isStructured,
	namespace,
	language,
}: {
	entries: [string, string][];
	isStructured: boolean;
	namespace: string;
	language: string;
}) {
	const dictionary = orderedDictionary();

	if (!isStructured) {
		for (const [name, text] of entries) {
			dictionary[name] = text;
		}

		return dictionary;
	}

	const paths = new Map(entries.map(([name, text]) => [name, { segments: name.split('.'), text }]));
	const flatPrefixes = findFlatPrefixes(paths, namespace, language);

	for (const [name, { segments, text }] of paths) {
		const fallsBackToFlat =
			segments.length > TRANSLATION_FILE_DEPTH_LIMIT ||
			segments.some((_, index) => flatPrefixes.has(segments.slice(0, index + 1).join('.')));

		if (fallsBackToFlat) {
			dictionary[name] = text;

			continue;
		}

		let node = dictionary;
		const parents = segments.slice(0, -1);

		for (const segment of parents) {
			const existing = node[segment];
			const child = typeof existing === 'object' ? existing : orderedDictionary();

			node[segment] = child;
			node = child;
		}

		node[segments.at(-1) ?? name] = text;
	}

	return dictionary;
}

const JSON_FILE = {
	extension: 'json',
	mediaType: 'application/json',
	serialize: (dictionary: Dictionary) => `${JSON.stringify(dictionary, null, JSON_INDENT)}\n`,
} as const;

const YAML_FILE = {
	extension: 'yaml',
	mediaType: 'application/yaml',
	serialize: (dictionary: Dictionary) => stringify(dictionary),
} as const;

export const EXPORT_FORMATS = {
	'flat-json': { ...JSON_FILE, label: 'Flat JSON', structured: false },
	'structured-json': { ...JSON_FILE, label: 'Structured JSON', structured: true },
	'flat-yaml': { ...YAML_FILE, label: 'Flat YAML', structured: false },
	'structured-yaml': { ...YAML_FILE, label: 'Structured YAML', structured: true },
} as const;

export type ExportFormat = keyof typeof EXPORT_FORMATS;
export const DEFAULT_EXPORT_FORMAT: ExportFormat = 'flat-json';
export const EXPORT_FORMAT_VALUES = Object.keys(EXPORT_FORMATS) as ExportFormat[];
export const EXPORT_FORMAT_OPTIONS = EXPORT_FORMAT_VALUES.map((value) => {
	const { label, extension, mediaType } = EXPORT_FORMATS[value];

	return { value, label, extension, mediaType };
});

export type ExportFormatOption = (typeof EXPORT_FORMAT_OPTIONS)[number];

export function serializeExportDocument({
	format,
	namespace,
	language,
	entries,
}: {
	format: ExportFormat;
	namespace: string;
	language: string;
	entries: [string, string][];
}) {
	const definition = EXPORT_FORMATS[format];
	const dictionary = dictionaryFor({ entries, isStructured: definition.structured, namespace, language });

	return Buffer.from(definition.serialize(dictionary));
}
