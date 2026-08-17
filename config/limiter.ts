import { defineConfig, stores } from '@adonisjs/limiter';
import type { InferLimiters } from '@adonisjs/limiter/types';

import env from '#start/env';

const limiterConfig = defineConfig({
	default: env.get('LIMITER_STORE'),

	stores: {
		/**
		 * Database store to save rate limiting data. No Redis instance is
		 * provisioned for this project, so this is the production default.
		 */
		database: stores.database({
			tableName: 'rate_limits',
		}),

		/**
		 * Memory store used in tests to avoid persisting rate-limit rows.
		 */
		memory: stores.memory({}),
	},
});

export default limiterConfig;

declare module '@adonisjs/limiter/types' {
	export interface LimitersList extends InferLimiters<typeof limiterConfig> {}
}
