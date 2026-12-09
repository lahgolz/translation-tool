import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import Project from '#projects/models/project';
import ProjectLanguage from '#projects/models/project_language';

import { SourceItemQuery } from '../../queries/source_item_query.ts';

const sourceItemQuery = new SourceItemQuery();

function projectWithLanguages(...languageCodes: string[]) {
	const project = new Project();
	const languages = languageCodes.map((languageCode) => {
		const language = new ProjectLanguage();
		language.languageCode = languageCode;

		return language;
	});
	project.$setRelated('languages', languages);

	return project;
}

test.group('SourceItemQuery.languageCodes', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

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
