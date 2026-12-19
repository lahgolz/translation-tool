import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import type { InvitationFailure } from '../queries/invitation_query.ts';
import { InvitationAcceptanceService } from '../services/invitation_acceptance_service.ts';

const FAILURE_MESSAGES: Record<InvitationFailure | 'invalid_credentials' | 'account_missing', string> = {
	not_found: 'This invitation link is invalid.',
	expired: 'This invitation link has expired.',
	accepted: 'This invitation has already been used.',
	wrong_account: 'This invitation was sent to a different email address.',
	account_exists: 'An account already exists for this invitation. Sign in to accept it.',
	account_missing: 'Create an account to accept this invitation.',
	already_member: 'You already have access, this invitation is no longer needed.',
	languages_unavailable: 'This invitation includes a language that is no longer available. Ask for a new invitation.',
	grant_unavailable: 'This invitation no longer grants access. Ask for a new invitation.',
	invalid_credentials: 'Invalid email or password',
};

@inject()
export default class InvitationAcceptanceController {
	constructor(private invitationAcceptanceService: InvitationAcceptanceService) {}

	async show({ params, auth, inertia }: HttpContext) {
		const result = await this.invitationAcceptanceService.inspect(params.token, auth.user ?? null);

		if (!result.success) {
			return inertia.render('invitations/invalid', { message: FAILURE_MESSAGES[result.failure] });
		}

		return inertia.render('invitations/show', result.props);
	}

	async accept(context: HttpContext) {
		const { params, response, session } = context;
		const result = await this.invitationAcceptanceService.accept(params.token, context);

		if (!result.success) {
			session.flash('error', FAILURE_MESSAGES[result.failure]);

			return response.redirect().toRoute('invitations.show', { token: params.token });
		}

		session.flash('success', `You now have access to ${result.scope}`);

		return result.projectId !== null && result.destination
			? response.redirect().toRoute(result.destination, { projectId: result.projectId })
			: response.redirect().toRoute('projects.index');
	}
}
