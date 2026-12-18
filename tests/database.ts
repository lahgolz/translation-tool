import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

import env from '#start/env';

const testDatabase: { truncate?: () => Promise<void>; ownedSqliteFile?: string } = {};

export async function prepareTestDatabase() {
	if (testDatabase.truncate) {
		return;
	}

	if (env.get('DB_CONNECTION') === 'sqlite') {
		const filename = app.config.get<string>('database.connections.sqlite.connection.filename');

		if (env.get('DB_FILENAME') === undefined) {
			testDatabase.ownedSqliteFile = filename;
		}

		await mkdir(path.dirname(filename), { recursive: true });
	}

	testDatabase.truncate = await testUtils.db().truncate();
}

export async function truncateTestDatabase() {
	await testDatabase.truncate?.();
}

export async function removeTestDatabase() {
	const filename = testDatabase.ownedSqliteFile;

	if (filename) {
		await Promise.all(
			['', '-shm', '-wal', '-journal'].map(async (suffix) => rm(`${filename}${suffix}`, { force: true })),
		);
	}
}
