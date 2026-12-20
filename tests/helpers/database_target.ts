import path from 'node:path';

const TEST_NAME = /(?:^|[-_])test(?:$|[-_])/i;

export function assertPostgresTestTarget(name: string) {
	if (!TEST_NAME.test(name)) {
		throw new Error('Use a dedicated PostgreSQL database with a test-specific name, e.g. translation_test.');
	}
}

export function assertSqliteTestTarget(filename: string, directory: string) {
	const target = path.resolve(filename);

	if (
		path.dirname(target) !== path.resolve(directory) ||
		path.extname(target) !== '.sqlite3' ||
		!TEST_NAME.test(path.basename(target, '.sqlite3'))
	) {
		throw new Error('Use a test-specific SQLite filename in the application tmp directory, e.g. test-local.sqlite3.');
	}
}
