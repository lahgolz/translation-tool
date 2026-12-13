import { test } from '@japa/runner';

import { selectEditorLanguages } from '../../lib/editor_languages.ts';

test.group('selectEditorLanguages', () => {
	test('returns every project language when no filter is requested', ({ assert }) => {
		const codes = Array.of('en', 'fr', 'de');

		assert.deepEqual(selectEditorLanguages(codes), ['en', 'fr', 'de']);
	});

	test('trims and deduplicates requested languages', ({ assert }) => {
		const codes = Array.of('en', 'fr', 'de');

		assert.deepEqual(selectEditorLanguages(codes, ' fr, en, fr '), ['fr', 'en']);
	});

	test('ignores requested languages that are not active in the project', ({ assert }) => {
		const codes = Array.of('en', 'fr');

		assert.deepEqual(selectEditorLanguages(codes, 'de, fr'), ['fr']);
	});

	test('falls back to every project language when the filter has no valid values', ({ assert }) => {
		const codes = Array.of('en', 'fr');

		assert.deepEqual(selectEditorLanguages(codes, 'de, , '), ['en', 'fr']);
	});
});
