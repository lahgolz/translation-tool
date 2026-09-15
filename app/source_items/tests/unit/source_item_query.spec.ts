import SourceItemQuery from '#source_items/queries/source_item_query';
import { test } from '@japa/runner';

import type Project from '#projects/models/project';

const sourceItemQuery = new SourceItemQuery();

function projectWithLanguages(...languageCodes: string[]) {
	return {
		languages: languageCodes.map((languageCode) => ({ languageCode })),
	} as Project;
}

test.group('SourceItemQuery.languageCodes', () => {
	test('returns every project language when no filter is requested', ({ assert }) => {
		const project = projectWithLanguages('en', 'fr', 'de');

		assert.deepEqual(sourceItemQuery.languageCodes(project), ['en', 'fr', 'de']);
	});

	test('trims and deduplicates requested languages', ({ assert }) => {
		const project = projectWithLanguages('en', 'fr', 'de');

		assert.deepEqual(sourceItemQuery.languageCodes(project, ' fr, en, fr '), ['fr', 'en']);
	});

	test('ignores requested languages that are not active in the project', ({ assert }) => {
		const project = projectWithLanguages('en', 'fr');

		assert.deepEqual(sourceItemQuery.languageCodes(project, 'de, fr'), ['fr']);
	});

	test('falls back to every project language when the filter has no valid values', ({ assert }) => {
		const project = projectWithLanguages('en', 'fr');

		assert.deepEqual(sourceItemQuery.languageCodes(project, 'de, , '), ['en', 'fr']);
	});
});
