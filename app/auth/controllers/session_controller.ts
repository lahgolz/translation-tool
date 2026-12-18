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

	async store(context: HttpContext) {
		const { request, response, session } = context;
		const { email, password } = await request.validateUsing(loginValidator);
		const result = await this.sessionService.authenticate({ flow: 'login', email, password, ip: request.ip() });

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

		await this.sessionService.establish(context, result.user);

		return response.redirect().toRoute('projects.index');
	}

	async destroy({ auth, response }: HttpContext) {
		await auth.use('web').logout();

		response.redirect().toRoute('session.create');
	}
}
