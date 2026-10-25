import { ValidationError } from '@vinejs/vine';

type Dictionary = { [key: string]: string | Dictionary | undefined };

export function invalid(field: string, message: string): never {
	throw new ValidationError([{ field, message, rule: 'export' }]);
}

export function namespaceFolder(namespace: string) {
	return Array.from(Buffer.from(namespace), (byte) => {
		const character = String.fromCharCode(byte);

		return /[A-Za-z0-9_-]/.test(character) ? character : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
	}).join('');
}

export function dictionaryFor(entries: [string, string][], structured: boolean, namespace: string, language: string) {
	const dictionary: Dictionary = Object.create(null);
	const paths = new Map(
		entries.map(([name, text]) => [name, { segments: structured ? name.split('.') : [name], text }]),
	);
	const keyPaths = new Set(paths.keys());
	const flatPrefixes = new Set<string>();

	for (const [name, { segments }] of paths) {
		if (structured && segments.some((segment) => segment === '')) {
			invalid(
				'format',
				`Key "${name}" has an empty path segment in namespace "${namespace || '(none)'}", language ${language}. Use flat output.`,
			);
		}

		for (let index = 1; index < segments.length; index += 1) {
			const prefix = segments.slice(0, index).join('.');

			if (keyPaths.has(prefix)) {
				flatPrefixes.add(prefix);
			}
		}
	}

	for (const [name, { segments, text }] of paths) {
		const fallsBackToFlat =
			!structured || segments.some((_, index) => flatPrefixes.has(segments.slice(0, index + 1).join('.')));

		if (fallsBackToFlat) {
			dictionary[name] = text;
			continue;
		}

		let node = dictionary;

		for (const segment of segments.slice(0, -1)) {
			const existing = node[segment];
			const child: Dictionary = typeof existing === 'object' ? existing : Object.create(null);

			node[segment] = child;
			node = child;
		}

		node[segments[segments.length - 1]] = text;
	}

	return dictionary;
}
