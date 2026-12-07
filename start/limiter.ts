/*
|--------------------------------------------------------------------------
| Define HTTP limiters
|--------------------------------------------------------------------------
*/

import type { HttpContext } from '@adonisjs/core/http';
import type { NextFn } from '@adonisjs/core/types/http';
import limiter from '@adonisjs/limiter/services/main';

const MAX_REQUESTS_PER_MINUTE = 20;

/**
 * Per-IP throttle for public, unauthenticated mutation routes (invitation
 * acceptance) that would otherwise have no abuse control at all.
 */
export async function throttle(context: HttpContext, next: NextFn) {
	const publicLimiter = limiter.use({ requests: MAX_REQUESTS_PER_MINUTE, duration: '1 minute' });

	await publicLimiter.consume(`public_${context.request.ip()}`);

	return next();
}
