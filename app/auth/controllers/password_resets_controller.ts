import type { HttpContext } from '@adonisjs/core/http';
import limiter from '@adonisjs/limiter/services/main';

import passwordResetService from '../services/password_reset_service.ts';
import { forgotPasswordValidator, resetPasswordValidator } from '../validators/user.ts';

export default class PasswordResetsController {
	async create({ inertia }: HttpContext) {
		return inertia.render('auth/forgot-password', {});
	}

	async store({ request, response, session }: HttpContext) {
		const { email } = await request.validateUsing(forgotPasswordValidator);

		const resetLimiter = limiter.use({ requests: 5, duration: '1 hour', blockDuration: '1 hour' });

		await resetLimiter.attempt(`password_reset_${request.ip()}_${email}`, async () =>
			passwordResetService.requestReset(email),
		);

		session.flash('success', 'If an account exists for that email, we sent a link to reset the password.');
		response.redirect().toRoute('password_resets.create');
	}

	async edit({ params, inertia }: HttpContext) {
		return inertia.render('auth/reset-password', { token: params.token });
	}

	async update({ request, response, session }: HttpContext) {
		const { token, password } = await request.validateUsing(resetPasswordValidator);

		const wasReset = await passwordResetService.resetPassword(token, password);

		if (!wasReset) {
			session.flash('error', 'This password reset link is invalid or has expired.');
			response.redirect().toRoute('password_resets.create');

			return;
		}

		session.flash('success', 'Your password has been reset. You can now log in.');
		response.redirect().toRoute('session.create');
	}
}
