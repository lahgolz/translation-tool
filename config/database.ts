import app from '@adonisjs/core/services/app';
import { defineConfig } from '@adonisjs/lucid';
import { randomUUID } from 'node:crypto';

import env from '#start/env';

const defaultSqliteFilename = app.inTest ? `test-${randomUUID()}.sqlite3` : 'db.sqlite3';

const migrationsConfig = {
	/**
	 * Sort migration files naturally by filename.
	 */
	naturalSort: true,

	/**
	 * Paths containing migration files.
	 */
	paths: [
		'database/migrations',
		'app/users/database/migrations',
		'app/common/database/migrations',
		'app/permissions/database/migrations',
		'app/projects/database/migrations',
		'app/memberships/database/migrations',
		'app/source_items/database/migrations',
	],
};

const seedersConfig = {
	/**
	 * Paths containing seeder files.
	 */
	paths: [
		'database/seeders',
		'app/users/database/seeders',
		'app/common/database/seeders',
		'app/permissions/database/seeders',
		'app/projects/database/seeders',
	],
};

const databaseConfig = defineConfig({
	/**
	 * Default connection used for all queries.
	 */
	connection: env.get('DB_CONNECTION'),

	connections: {
		/**
		 * SQLite connection (for tests).
		 */
		sqlite: {
			client: 'better-sqlite3',

			connection: {
				filename: app.tmpPath(env.get('DB_FILENAME', defaultSqliteFilename)),
			},

			/**
			 * Required by Knex for SQLite defaults.
			 */
			useNullAsDefault: true,

			migrations: migrationsConfig,
			seeders: seedersConfig,
			debug: app.inDev,
		},

		/**
		 * PostgreSQL connection (default).
		 */
		pg: {
			client: 'pg',

			connection: {
				host: env.get('DB_HOST'),
				port: env.get('DB_PORT', 5432),
				user: env.get('DB_USER'),
				password: env.get('DB_PASSWORD'),
				database: env.get('DB_DATABASE'),
			},

			migrations: migrationsConfig,
			seeders: seedersConfig,
			debug: app.inDev,
		},
	},
});

export default databaseConfig;
