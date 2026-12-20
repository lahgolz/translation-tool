import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import type { NextFn } from '@adonisjs/core/types/http';

import { SessionService } from '../services/session_service.ts';

/**
 * Silent auth middleware can be used as a global middleware to silent check
 * if the user is logged-in or not.
 *
 * The request continues as usual, even when the user is not logged-in.
 */
@inject()
export default class SilentAuthMiddleware {
	constructor(private sessionService: SessionService) {}

	async handle(context: HttpContext, next: NextFn) {
		await this.sessionService.check(context);

		return next();
	}
}
