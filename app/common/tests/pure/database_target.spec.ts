import { test } from '@japa/runner';
import path from 'node:path';

import { assertPostgresTestTarget, assertSqliteTestTarget } from '#test-helpers/database_target';

test.group('Test database targets', () => {
	test('accepts dedicated PostgreSQL names and rejects general-purpose databases', ({ assert }) => {
		for (const name of ['translation_test', 'test_local', 'translation_test_shard']) {
			assert.doesNotThrow(() => assertPostgresTestTarget(name));
		}

		for (const name of ['postgres', 'translation', 'contest', 'testing']) {
			assert.throws(() => assertPostgresTestTarget(name), /test-specific name/);
		}
	});

	test('restricts SQLite test targets to independent test-named files in tmp', ({ assert }) => {
		const directory = path.resolve('tmp');

		assert.doesNotThrow(() => assertSqliteTestTarget(path.join(directory, 'test-local.sqlite3'), directory));

		for (const filename of ['db.sqlite3', '../test-other.sqlite3', 'test-local.db', 'test/subfile.sqlite3']) {
			assert.throws(
				() => assertSqliteTestTarget(path.join(directory, filename), directory),
				/test-specific SQLite filename/,
			);
		}
	});
});
