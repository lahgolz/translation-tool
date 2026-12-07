import { ValidationError } from '@vinejs/vine';

const HEX_RADIX = 16;
const HEX_BYTE_LENGTH = 2;

type Dictionary = { [key: string]: string | Dictionary | undefined };
type DictionaryPath = { segments: string[]; text: string };

export function invalid(field: string, message: string): never {
	throw new ValidationError([{ field, message, rule: 'export' }]);
}

export function namespaceFolder(namespace: string) {
	return Array.from(Buffer.from(namespace), (byte) => {
		const character = String.fromCodePoint(byte);

		return /[A-Za-z0-9_-]/.test(character)
			? character
			: `%${byte.toString(HEX_RADIX).toUpperCase().padStart(HEX_BYTE_LENGTH, '0')}`;
	}).join('');
}

export function compareText(left: string, right: string) {
	if (left === right) {
		return 0;
	}

	return left < right ? -1 : 1;
}

function findFlatPrefixes(paths: Map<string, DictionaryPath>, namespace: string, language: string) {
	const flatPrefixes = new Set<string>();

	for (const [name, { segments }] of paths) {
		if (segments.includes('')) {
			invalid(
				'format',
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

export function dictionaryFor(entries: [string, string][], isStructured: boolean, namespace: string, language: string) {
	const dictionary: Dictionary = Object.create(null);

	if (!isStructured) {
		for (const [name, text] of entries) {
			dictionary[name] = text;
		}

		return dictionary;
	}

	const paths = new Map(entries.map(([name, text]) => [name, { segments: name.split('.'), text }]));
	const flatPrefixes = findFlatPrefixes(paths, namespace, language);

	for (const [name, { segments, text }] of paths) {
		const fallsBackToFlat = segments.some((_, index) => flatPrefixes.has(segments.slice(0, index + 1).join('.')));

		if (fallsBackToFlat) {
			dictionary[name] = text;
			continue;
		}

		let node = dictionary;
		const parents = segments.slice(0, -1);

		for (const segment of parents) {
			const existing = node[segment];
			const child: Dictionary = typeof existing === 'object' ? existing : Object.create(null);

			node[segment] = child;
			node = child;
		}

		node[segments.at(-1) ?? name] = text;
	}

	return dictionary;
}
