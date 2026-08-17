import type { HttpContext } from '@adonisjs/core/http';
import type { NextFn } from '@adonisjs/core/types/http';

/**
 * Silent auth middleware can be used as a global middleware to silent check
 * if the user is logged-in or not.
 *
 * The request continues as usual, even when the user is not logged-in.
 */
export default class SilentAuthMiddleware {
	async handle(context: HttpContext, next: NextFn) {
		const { auth, session } = context;

		await auth.check();

		const user = auth.user;

		if (user) {
			const sessionVersion = session.get('authVersion');

			if (!sessionVersion) {
				session.put('authVersion', user.authVersion);
			} else if (sessionVersion !== user.authVersion) {
				await auth.use('web').logout();
			}
		}

		return next();
	}
}
