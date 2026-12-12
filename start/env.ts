/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env';

const isPostgresOptional = () => process.env.DB_CONNECTION !== 'pg';

export default await Env.create(new URL('../', import.meta.url), {
	// Node
	NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
	PORT: Env.schema.number(),
	HOST: Env.schema.string({ format: 'host' }),
	LOG_LEVEL: Env.schema.string(),

	// App
	APP_KEY: Env.schema.secret(),
	APP_URL: Env.schema.string({ format: 'url', tld: false }),

	// Session
	SESSION_DRIVER: Env.schema.enum(['cookie', 'memory', 'database'] as const),

	// Rate limiter
	LIMITER_STORE: Env.schema.enum(['database', 'memory'] as const),

	// Database
	DB_CONNECTION: Env.schema.enum(['sqlite', 'pg'] as const),
	DB_HOST: Env.schema.string.optionalWhen(isPostgresOptional, { format: 'host' }),
	DB_PORT: Env.schema.number.optional(),
	DB_USER: Env.schema.string.optionalWhen(isPostgresOptional),
	DB_PASSWORD: Env.schema.string.optionalWhen(isPostgresOptional),
	DB_DATABASE: Env.schema.string.optionalWhen(isPostgresOptional),
	DB_FILENAME: Env.schema.string.optional(),

	// Default admin
	DEFAULT_ADMIN_EMAIL: Env.schema.string({ format: 'email' }),
	DEFAULT_ADMIN_PASSWORD: Env.schema.string(),

	/*
|----------------------------------------------------------
| Variables for configuring the mail package
|----------------------------------------------------------
*/
	MAIL_MAILER: Env.schema.enum(['smtp'] as const),
	MAIL_FROM_NAME: Env.schema.string(),
	MAIL_FROM_ADDRESS: Env.schema.string(),
	SMTP_HOST: Env.schema.string(),
	SMTP_PORT: Env.schema.number(),

	/*
  |----------------------------------------------------------
  | Variables for configuring the drive package
  |----------------------------------------------------------
  */
	AWS_ACCESS_KEY_ID: Env.schema.string(),
	AWS_SECRET_ACCESS_KEY: Env.schema.string(),
	AWS_REGION: Env.schema.string(),
	S3_BUCKET: Env.schema.string(),
	S3_ENDPOINT: Env.schema.string.optional({ format: 'url', tld: false }),
});
