/*
|--------------------------------------------------------------------------
| Define HTTP limiters
|--------------------------------------------------------------------------
*/

import type { HttpContext } from '@adonisjs/core/http';
import type { NextFn } from '@adonisjs/core/types/http';
import limiter from '@adonisjs/limiter/services/main';

/**
 * Per-IP throttle for public, unauthenticated mutation routes (invitation
 * acceptance) that would otherwise have no abuse control at all.
 */
export async function throttle(ctx: HttpContext, next: NextFn) {
	const publicLimiter = limiter.use({ requests: 20, duration: '1 minute' });

	await publicLimiter.consume(`public_${ctx.request.ip()}`);

	return next();
}
