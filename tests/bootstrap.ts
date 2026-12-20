import { authApiClient } from '@adonisjs/auth/plugins/api_client';
import { authBrowserClient } from '@adonisjs/auth/plugins/browser_client';
import app from '@adonisjs/core/services/app';
import router from '@adonisjs/core/services/router';
import testUtils from '@adonisjs/core/services/test_utils';
import { inertiaApiClient } from '@adonisjs/inertia/plugins/api_client';
import limiter from '@adonisjs/limiter/services/main';
import { sessionApiClient } from '@adonisjs/session/plugins/api_client';
import { sessionBrowserClient } from '@adonisjs/session/plugins/browser_client';
import { shieldApiClient } from '@adonisjs/shield/plugins/api_client';
import { apiClient } from '@japa/api-client';
import { assert } from '@japa/assert';
import { browserClient } from '@japa/browser-client';
import { expect } from '@japa/expect';
import { pluginAdonisJS } from '@japa/plugin-adonisjs';
import type { Config } from '@japa/runner/types';
import { snapshot } from '@japa/snapshot';
import path from 'node:path';

import env from '#start/env';
import { logBrowser } from '#test-helpers/log_browser';

import { prepareTestDatabase, truncateTestDatabase } from './database.ts';

/**
 * This file is imported by the "bin/test.ts" entrypoint file
 */

/**
 * Configure Japa plugins in the plugins array.
 * Learn more - https://japa.dev/docs/runner-config#plugins-optional
 */
export const plugins: Config['plugins'] = [
	assert(),
	pluginAdonisJS(app, { baseURL: env.get('APP_URL') }),
	apiClient(),
	inertiaApiClient(app),
	sessionApiClient(app),
	shieldApiClient(),
	authApiClient(app),
	browserClient({
		runInSuites: ['browser'],
		contextOptions: {
			baseURL: env.get('APP_URL'),
		},
		tracing: {
			enabled: true,
			event: 'onError',
			cleanOutputDirectory: true,
			outputDirectory: path.join(import.meta.dirname, './traces'),
		},
	}),
	sessionBrowserClient(app),
	authBrowserClient(app),
	snapshot(),
	expect(),
	logBrowser(),
];

/**
 * Configure lifecycle function to run before and after all the
 * tests.
 *
 * The setup functions are executed before all the tests
 * The teardown functions are executer after all the tests
 */
export const runnerHooks: Required<Pick<Config, 'setup' | 'teardown'>> = {
	setup: [],
	teardown: [truncateTestDatabase],
};

export { removeTestDatabase } from './database.ts';

/**
 * Configure suites by tapping into the test suite instance.
 * Learn more - https://japa.dev/docs/test-suites#lifecycle-hooks
 */
export const configureSuite: Config['configureSuite'] = (suite) => {
	if (suite.name === 'pure') {
		return suite;
	}

	suite.setup(prepareTestDatabase);

	if (suite.name === 'concurrency') {
		suite.setup(() => router.commit());
	}

	const resetTestState = async () => {
		await limiter.clear(['memory']);

		return suite.name === 'concurrency' ? truncateTestDatabase : testUtils.db().wrapInGlobalTransaction();
	};

	suite.onTest((test) => test.setup(resetTestState));
	suite.onGroup((group) => group.each.setup(resetTestState));

	if (['browser', 'functional', 'e2e'].includes(suite.name)) {
		return suite.setup(async () => testUtils.httpServer().start());
	}

	return suite;
};
