import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { SessionService } from '../services/session_service.ts';
import { loginValidator } from '../validators/user.ts';

const SECONDS_PER_MINUTE = 60;

@inject()
export default class SessionController {
	constructor(private sessionService: SessionService) {}

	async create({ inertia }: HttpContext) {
		inertia.clearHistory();

		return inertia.render('auth/login', {});
	}

	async store({ request, auth, response, session }: HttpContext) {
		const { email, password } = await request.validateUsing(loginValidator);
		const result = await this.sessionService.authenticate(email, password, request.ip());

		if (result.status === 'limited') {
			session.flash(
				'error',
				`Too many attempts. Try again in ${Math.ceil(result.availableIn / SECONDS_PER_MINUTE)} minute(s).`,
			);

			return response.redirect().back();
		}

		if (result.status === 'invalid') {
			session.flash('error', 'Invalid email or password');

			return response.redirect().back();
		}

		await auth.use('web').login(result.user);
		session.put('authVersion', result.user.authVersion);

		return response.redirect().toRoute('projects.index');
	}

	async destroy({ auth, response }: HttpContext) {
		await auth.use('web').logout();

		response.redirect().toRoute('session.create');
	}
}
