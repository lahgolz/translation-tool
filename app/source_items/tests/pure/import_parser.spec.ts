import { test } from '@japa/runner';
import { strToU8, UnzipInflate, zipSync } from 'fflate';
import { mock } from 'node:test';
import { stringify } from 'yaml';

import { dictionaryFor, namespaceFolder, TRANSLATION_FILE_DEPTH_LIMIT } from '../../lib/translation_file_format.ts';
import { compareText } from '../../lib/utils.ts';
import { IMPORT_LIMITS, parseImportUploads } from '../../services/import_parser.ts';

function upload(name: string, content: string | Uint8Array) {
	return { name, bytes: typeof content === 'string' ? Buffer.from(content) : content };
}

function parseOne(name: string, content: string) {
	return parseImportUploads([upload(name, content)]);
}

function errorOf(name: string, content: string) {
	const result = parseOne(name, content);

	return result.errors.map((item) => item.message).join(' | ');
}

function sorted(entries: Iterable<[string, string]>) {
	return [...entries].toSorted(([a], [b]) => compareText(a, b));
}

const ENTRIES: [string, string][] = [
	['auth.title', '  Bonjour\n世界\n'],
	['auth.login.button', 'Se connecter'],
	['__proto__', 'yes'],
	['constructor', '123'],
	['empty', ''],
	['null', 'null'],
	['boolean', 'true'],
	['emoji', '👋🏽 \t tab'],
];

test.group('Import parser', () => {
	for (const structured of [false, true]) {
		for (const json of [true, false]) {
			test(`reads ${structured ? 'structured' : 'flat'} ${json ? 'JSON' : 'YAML'} export output exactly`, ({
				assert,
			}) => {
				const dictionary = dictionaryFor({ entries: ENTRIES, isStructured: structured, namespace: '', language: 'fr' });
				const text = json ? JSON.stringify(dictionary, null, 2) : stringify(dictionary);
				const { files, errors } = parseOne(`fr.${json ? 'json' : 'yaml'}`, text);

				assert.deepEqual(errors, []);
				assert.equal(files[0].detectedLanguage, 'fr');
				assert.isNull(files[0].detectedNamespace);
				assert.equal(files[0].structure, structured ? 'nested' : 'flat');
				assert.deepEqual(sorted(files[0].entries), sorted(ENTRIES));
			});
		}
	}

	test('accepts mixed nested objects and dotted keys from colliding export paths', ({ assert }) => {
		const entries: [string, string][] = [
			['a', 'flat parent'],
			['a.b', 'child of flat parent'],
			['c.d.e', 'nested'],
			['c.f', 'sibling'],
		];
		const dictionary = dictionaryFor({ entries, isStructured: true, namespace: '', language: 'fr' });
		const { files, errors } = parseOne('fr.json', JSON.stringify(dictionary));

		assert.deepEqual(errors, []);
		assert.deepEqual(sorted(files[0].entries), sorted(entries));

		const mixed = parseOne('fr.yml', 'x:\n  "y.z": deep\n"x.w": flat\n');

		assert.deepEqual(sorted(mixed.files[0].entries), [
			['x.w', 'flat'],
			['x.y.z', 'deep'],
		]);
	});

	test('structured export keeps over-depth paths flat and round-trips both formats', ({ assert }) => {
		const maximumDepth = Array.from({ length: TRANSLATION_FILE_DEPTH_LIMIT }, () => 'a').join('.');
		const overDepth = `b.${maximumDepth}`;
		const entries: [string, string][] = [
			[maximumDepth, 'parent'],
			[overDepth, 'child'],
			['other.deep', 'nested'],
		];
		const dictionary = dictionaryFor({ entries, isStructured: true, namespace: '', language: 'en' });

		assert.equal(dictionary[overDepth], 'child');
		assert.deepEqual(Object.keys(dictionary.other ?? {}), ['deep']);

		for (const [name, content] of [
			['en.json', JSON.stringify(dictionary)],
			['en.yaml', stringify(dictionary)],
		]) {
			const result = parseOne(name, content);

			assert.deepEqual(result.errors, []);
			assert.deepEqual(sorted(result.files[0].entries), sorted(entries));
		}

		const atLimit = dictionaryFor({
			entries: [[maximumDepth, 'allowed']],
			isStructured: true,
			namespace: '',
			language: 'en',
		});
		const nested = parseOne('en.json', JSON.stringify(atLimit));

		assert.deepEqual(nested.errors, []);
		assert.equal(nested.files[0].structure, 'nested');
		assert.equal(nested.files[0].entries.get(maximumDepth), 'allowed');
	});

	test('rejects duplicate definitions', ({ assert }) => {
		assert.include(errorOf('fr.json', '{"a": "x", "a": "y"}'), 'defined more than once');
		assert.include(errorOf('fr.yaml', 'a: x\na: y\n'), 'defined more than once');
		assert.include(errorOf('fr.json', '{"a.b": "x", "a": {"b": "y"}}'), 'more than once after flattening');
		assert.include(errorOf('fr.json', '{"__proto__": "x", "__proto__": "y"}'), 'defined more than once');
	});

	test('rejects large YAML imports and enforces the entry budget across files', ({ assert }) => {
		const yaml = Array.from({ length: 50_000 }, (_, index) => `key${index}: value`).join('\n');
		const started = performance.now();

		assert.include(errorOf('fr.yaml', yaml), 'limited to 10000');
		assert.isBelow(performance.now() - started, 2000, 'oversized YAML must be rejected without quadratic key scans');

		const entries = Object.fromEntries(Array.from({ length: IMPORT_LIMITS.entries }, (_, index) => [`k${index}`, 'v']));
		const result = parseImportUploads([
			upload('en.json', JSON.stringify(entries)),
			upload('fr.yaml', 'extra: value\n'),
		]);

		assert.lengthOf(result.files, 0);
		assert.include(result.errors[0].message, 'limited to 10000');
		assert.include(errorOf('fr.yaml', 'parent:\n  title: first\n  title: second\n'), 'defined more than once');
	});

	test('rejects empty nested property names without changing flat dotted keys', ({ assert }) => {
		for (const [name, text] of [
			['fr.json', '{"":{"title":"Changed"}}'],
			['fr.json', '{"parent":{"":"Changed"}}'],
			['fr.yaml', '"":\n  title: Changed\n'],
			['fr.yaml', 'parent:\n  "": Changed\n'],
		]) {
			assert.include(errorOf(name, text), 'empty property name');
		}

		assert.deepEqual([...parseOne('fr.json', '{".title":"Value"}').files[0].entries], [['.title', 'Value']]);
	});

	test('stops ZIP inflation within the budget even when the declared size is false', ({ assert, cleanup }) => {
		const bomb = zipSync({ 'fr.json': new Uint8Array(32 * 1024 * 1024).fill(0x20) }, { level: 9 });
		// oxlint-disable-next-line unbound-method -- Called with the inflater instance below.
		const originalPush = UnzipInflate.prototype.push;
		let inflated = 0;
		const push = mock.method(
			UnzipInflate.prototype,
			'push',
			function (this: UnzipInflate, chunk: Uint8Array, isFinal: boolean) {
				const ondata = this.ondata;

				this.ondata = (error, data, end) => {
					inflated += error ? 0 : data.length;

					ondata(error, data, end);
				};

				try {
					originalPush.call(this, chunk, isFinal);
				} finally {
					this.ondata = ondata;
				}
			},
		);

		cleanup(() => push.mock.restore());

		assert.include(parseImportUploads([upload('export.zip', bomb)]).errors[0].message, 'expands to more than');
		assert.equal(inflated, 0, 'oversized declared entries are rejected before inflation');

		new DataView(bomb.buffer, bomb.byteOffset).setUint32(22, 0, true);

		assert.include(parseImportUploads([upload('export.zip', bomb)]).errors[0].message, 'expands to more than');
		assert.isAbove(inflated, IMPORT_LIMITS.expandedBytes);
		assert.isBelow(inflated, IMPORT_LIMITS.expandedBytes + 2 * 1024 * 1024);
	});

	test('preserves ZIP values across compressed chunk boundaries', ({ assert }) => {
		const text = Array.from({ length: 2000 }, (_, index) => index.toString(36)).join(' ');
		const archive = zipSync({ 'fr.json': strToU8(JSON.stringify({ title: text })) });
		const { files, errors } = parseImportUploads([upload('export.zip', archive)]);

		assert.isAbove(archive.length, 1024);
		assert.deepEqual(errors, []);
		assert.equal(files[0].entries.get('title'), text);
	});

	test('rejects invalid shapes and malformed documents', ({ assert }) => {
		const cases: [string, string, string][] = [
			['fr.json', '{"a": ["x"]}', 'array'],
			['fr.json', '{"a": 1}', 'must be a string'],
			['fr.json', '{"a": null}', 'must be a string'],
			['fr.json', '{"a": true}', 'must be a string'],
			['fr.json', '{"a": {}}', 'empty object'],
			['fr.json', '{}', 'no translations'],
			['fr.json', '["a"]', 'top level'],
			['fr.json', '{"a": "x",}', 'Malformed JSON'],
			['fr.json', "{'a': 'x'}", 'Malformed JSON'],
			['fr.json', '{"a": "x"} trailing', 'Unexpected content'],
			['fr.json', String.raw`{"a": "\q"}`, 'invalid string escape'],
			['fr.json', '{"a": "x', 'unterminated'],
			['fr.yaml', 'a:\n  - x\n', 'list'],
			['fr.yaml', 'a: 1\n', 'must be a string'],
			['fr.yaml', 'a:\n', 'must be a string'],
			['fr.yaml', 'a: {}\n', 'empty object'],
			['fr.yaml', '', 'top level'],
			['fr.yaml', '- a\n', 'top level'],
			['fr.yaml', '1: x\n', 'must be strings'],
			['fr.yaml', 'a: &x hi\nb: *x\n', 'alias'],
			['fr.yaml', 'a: !custom hi\n', 'custom tag'],
			['fr.yaml', '---\na: x\n---\nb: y\n', 'single YAML document'],
			['fr.yaml', 'a: "x\n', 'Malformed YAML'],
			['fr.json', '{" padded": "x"}', 'whitespace'],
			['fr.json', `{"${'k'.repeat(IMPORT_LIMITS.keyNameLength + 1)}": "x"}`, 'between 1 and'],
			['fr.json', '{"": "x"}', 'empty property name'],
		];

		for (const [name, content, message] of cases) {
			assert.include(errorOf(name, content), message, content);
		}

		const invalidUtf8 = parseImportUploads([upload('fr.json', new Uint8Array([0x7b, 0xff, 0x7d]))]);

		assert.include(invalidUtf8.errors[0].message, 'not valid UTF-8');
		assert.deepEqual(parseOne('fr.yaml', 'a: !!str 12\n').files[0].entries.get('a'), '12');
	});

	test('rejects unsupported uploads', ({ assert }) => {
		assert.include(parseImportUploads([upload('fr.txt', 'a')]).errors[0].message, 'Only .json');
		assert.include(
			parseImportUploads([upload('fr.json', '{"a":"x"}'), upload('fr.json', '{"a":"x"}')]).errors[0].message,
			'same name',
		);

		const archive = zipSync({ 'fr.json': strToU8('{"a":"x"}') });
		const mixed = parseImportUploads([upload('a.zip', archive), upload('fr.json', '{}')]);

		assert.include(mixed.errors[0].message, 'one ZIP');
		assert.include(parseImportUploads([]).errors[0].message, 'at least one file');
	});

	test('reads exported ZIP layouts and decodes namespace folders once', ({ assert }) => {
		const archive = zipSync({
			'fr.json': strToU8('{"root":"Racine"}'),
			[`${namespaceFolder('billing/invoices')}/fr.yaml`]: strToU8('title: Factures\n'),
			[`${namespaceFolder('%41 ü')}/de.json`]: strToU8('{"x":"y"}'),
			'empty-folder/': new Uint8Array(),
		});
		const { files, errors } = parseImportUploads([upload('export.zip', archive)]);

		assert.deepEqual(errors, []);
		assert.deepEqual(
			files.map((file) => [file.path, file.detectedNamespace, file.detectedLanguage]),
			[
				['fr.json', '', 'fr'],
				['billing%2Finvoices/fr.yaml', 'billing/invoices', 'fr'],
				['%2541%20%C3%BC/de.json', '%41 ü', 'de'],
			],
		);
	});

	test('rejects malformed archives, unsafe paths, and unsupported layouts', ({ assert }) => {
		const json = strToU8('{"a":"x"}');
		const cases: [Record<string, Uint8Array> | Uint8Array, string][] = [
			[new Uint8Array([1, 2, 3, 4, 5]), 'not a valid ZIP'],
			[zipSync({ '../fr.json': json }), 'unsafe path'],
			[zipSync({ '/etc/fr.json': json }), 'unsafe path'],
			[zipSync({ 'a/./fr.json': json }), 'unsafe path'],
			[zipSync({ 'a\\fr.json': json }), 'unsafe path'],
			[zipSync({ 'a//fr.json': json }), 'unsafe path'],
			[zipSync({ 'C:/fr.json': json }), 'unsafe path'],
			[zipSync({ 'inner.zip': zipSync({ 'fr.json': json }) }), 'nested archive'],
			[zipSync({ 'a/b/fr.json': json }), 'supported layout'],
			[zipSync({ 'readme.txt': json }), 'supported layout'],
			[zipSync({ 'a%2f/fr.json': json }), 'not an exported namespace folder'],
			[zipSync({ '%41/fr.json': json }), 'not an exported namespace folder'],
			[zipSync({ 'a b/fr.json': json }), 'not an exported namespace folder'],
			[zipSync({ 'folder/': new Uint8Array() }), 'no translation files'],
		];

		for (const [archive, message] of cases) {
			const bytes = archive instanceof Uint8Array ? archive : zipSync(archive);
			const result = parseImportUploads([upload('export.zip', bytes)]);

			assert.include(result.errors[0]?.message ?? '', message, message);
			assert.lengthOf(result.files, 0);
		}

		const valid = zipSync({ 'fr.json': json });

		const truncated = valid.slice(0, 40);

		assert.match(parseImportUploads([upload('export.zip', truncated)]).errors[0].message, /truncated|malformed/);

		const stored = zipSync({ 'fr.json': json }, { level: 0 });
		const duplicated = Buffer.concat([stored.subarray(0, 30 + 'fr.json'.length + json.length), stored]);

		assert.include(parseImportUploads([upload('export.zip', duplicated)]).errors[0].message, 'more than once');
	});

	test('rejects ZIPs cut between complete files or missing their directory', ({ assert }) => {
		const archive = Buffer.from(
			zipSync({ 'en.json': strToU8('{"a":"A"}'), 'fr.json': strToU8('{"a":"Aa"}') }, { level: 0 }),
		);
		const secondFile = archive.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), 4);
		const directory = archive.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));

		for (const end of [secondFile, directory, archive.length - 1]) {
			const result = parseImportUploads([upload('export.zip', archive.subarray(0, end))]);

			assert.lengthOf(result.files, 0);
			assert.lengthOf(result.errors, 1);
			assert.match(result.errors[0].message, /malformed|truncated/);
		}

		const mismatched = Buffer.from(archive);

		mismatched[directory + 46] = 0x78;

		const result = parseImportUploads([upload('export.zip', mismatched)]);

		assert.lengthOf(result.files, 0);
		assert.include(result.errors[0].message, 'directory does not match');
	});

	test('enforces resource limits', ({ assert }) => {
		const big = new Uint8Array(IMPORT_LIMITS.uploadBytes + 1);

		assert.include(parseImportUploads([upload('fr.json', big)]).errors[0].message, 'MiB or less');

		const bomb = zipSync({ 'fr.json': new Uint8Array(IMPORT_LIMITS.expandedBytes + 1).fill(0x20) }, { level: 9 });

		assert.isBelow(bomb.length, IMPORT_LIMITS.uploadBytes);
		assert.include(parseImportUploads([upload('export.zip', bomb)]).errors[0].message, 'expands to more than');

		const manyFiles = Object.fromEntries(
			Array.from({ length: IMPORT_LIMITS.files + 1 }, (_, index) => [`n${index}/fr.json`, strToU8('{"a":"x"}')]),
		);

		const archive = zipSync(manyFiles);

		assert.include(parseImportUploads([upload('export.zip', archive)]).errors[0].message, 'more than 100');
		assert.include(
			parseImportUploads(Array.from({ length: IMPORT_LIMITS.files + 1 }, (_, index) => upload(`${index}.json`, '{}')))
				.errors[0].message,
			'at most 100',
		);

		const entries = Object.fromEntries(
			Array.from({ length: IMPORT_LIMITS.entries + 1 }, (_, index) => [`k${index}`, 'v']),
		);

		assert.include(parseOne('fr.json', JSON.stringify(entries)).errors[0].message, 'limited to 10000');

		const deep = `${'{"a":'.repeat(IMPORT_LIMITS.depth)}"x"${'}'.repeat(IMPORT_LIMITS.depth)}`;
		const tooDeep = `${'{"a":'.repeat(IMPORT_LIMITS.depth + 1)}"x"${'}'.repeat(IMPORT_LIMITS.depth + 1)}`;

		assert.deepEqual(parseOne('fr.json', deep).errors, []);
		assert.include(parseOne('fr.json', tooDeep).errors[0].message, 'deeper than 50');

		const nestedYaml = Array.from({ length: 51 }, (_, index) => `${'  '.repeat(index)}a:`).join('\n');

		assert.include(parseOne('fr.yaml', `${nestedYaml} x\n`).errors[0].message, 'deeper than 50');

		const longValue = JSON.stringify({ a: 'x'.repeat(IMPORT_LIMITS.valueLength + 1) });

		assert.include(parseOne('fr.json', longValue).errors[0].message, 'longer than');

		const acceptedValue = 'x'.repeat(IMPORT_LIMITS.valueLength);

		assert.deepEqual(parseOne('fr.json', JSON.stringify({ a: acceptedValue })).errors, []);
	});
});
