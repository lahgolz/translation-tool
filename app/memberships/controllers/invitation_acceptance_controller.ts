import { errors } from '@adonisjs/auth';
import type { HttpContext } from '@adonisjs/core/http';

import User from '#users/models/user';

import invitationService, { type InvitationFailure } from '../services/invitation_service.ts';
import { loginForInvitationValidator, registerForInvitationValidator } from '../validators/memberships.ts';

const FAILURE_MESSAGES: Record<InvitationFailure, string> = {
	not_found: 'This invitation link is invalid.',
	expired: 'This invitation link has expired.',
	accepted: 'This invitation has already been used.',
	wrong_account: 'This invitation was sent to a different email address.',
};

export default class InvitationAcceptanceController {
	async show({ params, auth, inertia }: HttpContext) {
		const invitation = await invitationService.findByToken(params.token);
		const user = auth.user ?? null;
		const failure = invitationService.statusOf(invitation, user);

		if (failure || !invitation) {
			return inertia.render('invitations/invalid', { message: FAILURE_MESSAGES[failure ?? 'not_found'] });
		}

		const scope = invitation.project ? invitation.project.name : 'all projects';
		const existingAccount = user ? null : await invitationService.findUserByEmail(invitation.email);

		return inertia.render('invitations/show', {
			token: invitation.token,
			email: invitation.email,
			scope,
			mode: user ? 'confirm' : existingAccount ? 'login' : 'register',
		});
	}

	async accept({ params, auth, request, response, session }: HttpContext) {
		const invitation = await invitationService.findByToken(params.token);
		const user = auth.user ?? null;
		const failure = invitationService.statusOf(invitation, user);

		if (failure || !invitation) {
			session.flash('error', FAILURE_MESSAGES[failure ?? 'not_found']);

			return response.redirect().toRoute('invitations.show', { token: params.token });
		}

		const acceptedAs = user ?? (await this.authenticate(invitation.email, request, auth));

		if (!acceptedAs) {
			session.flash('error', 'Invalid email or password');

			return response.redirect().back();
		}

		const result = await invitationService.accept(params.token, acceptedAs);

		if (!result.success) {
			session.flash('error', FAILURE_MESSAGES[result.failure]);

			return response.redirect().toRoute('invitations.show', { token: params.token });
		}

		session.flash(
			'success',
			`You now have access to ${result.invitation.project ? result.invitation.project.name : 'all projects'}`,
		);

		return result.invitation.project
			? response.redirect().toRoute('projects.show', { slug: result.invitation.project.slug })
			: response.redirect().toRoute('projects.index');
	}

	private async authenticate(email: string, request: HttpContext['request'], auth: HttpContext['auth']) {
		const existingAccount = await invitationService.findUserByEmail(email);

		const user = existingAccount ? await this.loginExisting(email, request) : await this.registerNew(email, request);

		if (!user) {
			return null;
		}

		await auth.use('web').login(user);

		return user;
	}

	private async loginExisting(email: string, request: HttpContext['request']) {
		const { password } = await request.validateUsing(loginForInvitationValidator);

		try {
			return await User.verifyCredentials(email, password);
		} catch (error) {
			if (error instanceof errors.E_INVALID_CREDENTIALS) {
				return null;
			}

			throw error;
		}
	}

	private async registerNew(email: string, request: HttpContext['request']) {
		const { name, password } = await request.validateUsing(registerForInvitationValidator);

		return User.create({ email, name, password });
	}
}
