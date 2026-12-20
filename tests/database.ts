import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import type { Stats } from 'node:fs';
import { lstat, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

import env from '#start/env';

import { assertPostgresTestTarget, assertSqliteTestTarget } from './helpers/database_target.ts';

const testDatabase: { truncate?: () => Promise<void>; ownedSqliteFile?: string } = {};

async function prepareSqliteTarget() {
	const filename = app.config.get<string>('database.connections.sqlite.connection.filename');

	assertSqliteTestTarget(filename, app.tmpPath());

	await mkdir(path.dirname(filename), { recursive: true });

	let existing: Stats | undefined;

	try {
		existing = await lstat(filename);
	} catch (error) {
		if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
			throw error;
		}
	}

	if (existing && (!existing.isFile() || existing.nlink > 1)) {
		throw new Error('The SQLite test database must be a regular, independent file.');
	}

	if (env.get('DB_FILENAME') !== undefined) {
		return;
	}

	if (existing) {
		throw new Error('The generated SQLite test database already exists.');
	}

	testDatabase.ownedSqliteFile = filename;
}

export async function prepareTestDatabase() {
	if (testDatabase.truncate) {
		return;
	}

	if (env.get('DB_CONNECTION') === 'sqlite') {
		await prepareSqliteTarget();
	} else {
		assertPostgresTestTarget(app.config.get<string>('database.connections.pg.connection.database'));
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
