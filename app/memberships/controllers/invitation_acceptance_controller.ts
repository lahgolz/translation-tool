import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { SessionService } from '#auth/services/session_service';
import { ProjectPolicy } from '#projects/policies/project_policy';

import { InvitationAcceptanceService } from '../services/invitation_acceptance_service.ts';
import { InvitationService, type InvitationFailure } from '../services/invitation_service.ts';
import { PermissionResolver } from '../services/permission_resolver.ts';
import { loginForInvitationValidator, registerForInvitationValidator } from '../validators/memberships.ts';

const FAILURE_MESSAGES: Record<InvitationFailure, string> = {
	not_found: 'This invitation link is invalid.',
	expired: 'This invitation link has expired.',
	accepted: 'This invitation has already been used.',
	wrong_account: 'This invitation was sent to a different email address.',
	account_exists: 'An account already exists for this invitation. Sign in to accept it.',
	already_member: 'You already have access, this invitation is no longer needed.',
	languages_unavailable: 'This invitation includes a language that is no longer available. Ask for a new invitation.',
	grant_unavailable: 'This invitation no longer grants access. Ask for a new invitation.',
};

@inject()
export default class InvitationAcceptanceController {
	// oxlint-disable-next-line max-params
	constructor(
		private invitationAcceptanceService: InvitationAcceptanceService,
		private invitationService: InvitationService,
		private sessionService: SessionService,
		private projectPolicy: ProjectPolicy,
		private permissionResolver: PermissionResolver,
	) {}

	async show({ params, auth, inertia }: HttpContext) {
		const invitation = await this.invitationService.findByToken(params.token);
		const user = auth.user ?? null;
		const failure = await this.invitationAcceptanceService.statusOf(invitation, user);

		if (failure || !invitation) {
			return inertia.render('invitations/invalid', { message: FAILURE_MESSAGES[failure ?? 'not_found'] });
		}

		const existingAccount = user ? null : await this.invitationService.findUserByEmail(invitation.email);
		const guestMode = existingAccount ? 'login' : 'register';

		return inertia.render('invitations/show', {
			token: invitation.token,
			email: invitation.email,
			scope: invitation.project ? invitation.project.name : 'all projects',
			mode: user ? 'confirm' : guestMode,
		});
	}

	async accept(context: HttpContext) {
		const { params, auth, request, response, session } = context;
		const invitation = await this.invitationService.findByToken(params.token);
		const user = auth.user ?? null;
		const failure = await this.invitationAcceptanceService.statusOf(invitation, user);

		if (failure || !invitation) {
			session.flash('error', FAILURE_MESSAGES[failure ?? 'not_found']);

			return response.redirect().toRoute('invitations.show', { token: params.token });
		}

		const recipient = user ?? (await this.getRecipient(invitation.email, request));

		if (!recipient) {
			session.flash('error', 'Invalid email or password');

			return response.redirect().back();
		}

		const result = await this.invitationService.accept(params.token, recipient);

		if (!result.success) {
			session.flash('error', FAILURE_MESSAGES[result.failure]);

			return response.redirect().toRoute('invitations.show', { token: params.token });
		}

		const acceptedAs = result.user;

		if (!user) {
			await this.sessionService.establish(context, acceptedAs);
		}

		session.flash(
			'success',
			`You now have access to ${result.invitation.project ? result.invitation.project.name : 'all projects'}`,
		);

		this.permissionResolver.refresh(acceptedAs);

		const project = result.invitation.project;
		const destination = project ? await this.projectPolicy.destination(acceptedAs, project) : null;

		return project && destination
			? response.redirect().toRoute(destination, { projectId: project.id })
			: response.redirect().toRoute('projects.index');
	}

	private async getRecipient(email: string, request: HttpContext['request']) {
		const existingAccount = await this.invitationService.findUserByEmail(email);

		if (existingAccount) {
			const { password } = await request.validateUsing(loginForInvitationValidator);
			const result = await this.sessionService.authenticate({
				flow: 'invitation_login',
				email,
				password,
				ip: request.ip(),
			});

			return result.status === 'success' ? result.user : null;
		}

		return request.validateUsing(registerForInvitationValidator);
	}
}
