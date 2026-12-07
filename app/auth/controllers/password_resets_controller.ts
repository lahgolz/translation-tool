import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { PasswordResetService } from '../services/password_reset_service.ts';
import { forgotPasswordValidator, resetPasswordValidator } from '../validators/user.ts';

@inject()
export default class PasswordResetsController {
	constructor(private passwordResetService: PasswordResetService) {}

	async create({ inertia }: HttpContext) {
		return inertia.render('auth/forgot-password', {});
	}

	async store({ request, response, session }: HttpContext) {
		const { email } = await request.validateUsing(forgotPasswordValidator);

		await this.passwordResetService.requestResetWithRateLimit(email, request.ip());

		session.flash('success', 'If an account exists for that email, we sent a link to reset the password.');
		response.redirect().toRoute('password_resets.create');
	}

	async edit({ params, inertia }: HttpContext) {
		return inertia.render('auth/reset-password', { token: params.token });
	}

	async update({ request, response, session }: HttpContext) {
		const { token, password } = await request.validateUsing(resetPasswordValidator);

		const wasReset = await this.passwordResetService.resetPassword(token, password);

		if (!wasReset) {
			session.flash('error', 'This password reset link is invalid or has expired.');
			response.redirect().toRoute('password_resets.create');

			return;
		}

		session.flash('success', 'Your password has been reset. You can now log in.');
		response.redirect().toRoute('session.create');
	}
}
