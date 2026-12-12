import 'reflect-metadata';
import { Ignitor, prettyPrintError } from '@adonisjs/core';
import { configure, processCLIArgs, run } from '@japa/runner';
import * as reporters from '@japa/runner/reporters';

const FIRST_CLI_ARGUMENT = 2;

/*
|--------------------------------------------------------------------------
| Test runner entrypoint
|--------------------------------------------------------------------------
|
| The "test.ts" file is the entrypoint for running tests using Japa.
|
| Either you can run this file directly or use the "test"
| command to run this file and monitor file changes.
|
*/

process.env.NODE_ENV = 'test';

/**
 * URL to the application root. AdonisJS need it to resolve
 * paths to file and directories for scaffolding commands
 */
const APP_ROOT = new URL('../', import.meta.url);

/**
 * The importer is used to import files in context of the
 * application.
 */
async function importer(filePath: string) {
	if (filePath.startsWith('./') || filePath.startsWith('../')) {
		return import(new URL(filePath, APP_ROOT).href);
	}

	return import(filePath);
}

const activated = ['spec'];

if (process.env.GITHUB_ACTIONS === 'true') {
	activated.push('github');
}

try {
	await new Ignitor(APP_ROOT, { importer })
		.tap((app) => {
			app.booting(async () => {
				await import('#start/env');
			});
			app.listen('SIGTERM', async () => app.terminate());
			app.listenIf(app.managedByPm2, 'SIGINT', async () => app.terminate());
		})
		.testRunner()
		.configure(async (app) => {
			// oxlint-disable-next-line import/no-relative-parent-imports -- Japa loads its bootstrap after Adonis boots.
			const { runnerHooks, removeTestDatabase, ...config } = await import('../tests/bootstrap.js');

			processCLIArgs(process.argv.splice(FIRST_CLI_ARGUMENT));
			configure({
				...app.rcFile.tests,
				...config,
				setup: runnerHooks.setup,
				teardown: [
					...runnerHooks.teardown,
					async () => {
						try {
							await app.terminate();
						} finally {
							await removeTestDatabase();
						}
					},
				],
				reporters: {
					activated,
					list: [reporters.spec(), reporters.ndjson(), reporters.dot(), reporters.github()],
				},
			});
		})
		.run(async () => run());
} catch (error) {
	process.exitCode = 1;

	void prettyPrintError(error);
}
