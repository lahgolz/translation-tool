import { errors } from '@adonisjs/auth';
import type { HttpContext } from '@adonisjs/core/http';
import limiter from '@adonisjs/limiter/services/main';

import User from '#users/models/user';

import { loginValidator } from '../validators/user.ts';

export default class SessionController {
	async create({ inertia }: HttpContext) {
		inertia.clearHistory();

		return inertia.render('auth/login', {});
	}

	async store({ request, auth, response, session }: HttpContext) {
		const { email, password } = await request.validateUsing(loginValidator);

		const loginLimiter = limiter.use({ requests: 5, duration: '1 min', blockDuration: '20 mins' });
		const key = `login_${request.ip()}_${email}`;

		try {
			const [limitError, user] = await loginLimiter.penalize(key, async () => User.verifyCredentials(email, password));

			if (limitError) {
				session.flash(
					'error',
					`Too many attempts. Try again in ${Math.ceil(limitError.response.availableIn / 60)} minute(s).`,
				);
				response.redirect().back();

				return;
			}

			await auth.use('web').login(user);

			session.put('authVersion', user.authVersion);
		} catch (error) {
			if (!(error instanceof errors.E_INVALID_CREDENTIALS)) {
				throw error;
			}

			session.flash('error', 'Invalid email or password');
			response.redirect().back();

			return;
		}

		response.redirect().toRoute('projects.index');
	}

	async destroy({ auth, response }: HttpContext) {
		await auth.use('web').logout();

		response.redirect().toRoute('session.create');
	}
}
