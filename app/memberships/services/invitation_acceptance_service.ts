import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { SessionService } from '#auth/services/session_service';
import { ProjectPolicy, type ProjectDestination } from '#projects/policies/project_policy';
import type User from '#users/models/user';

import type { InvitationFailure } from '../queries/invitation_query.ts';
import { loginForInvitationValidator, registerForInvitationValidator } from '../validators/memberships.ts';
import { MembershipService } from './membership_service.ts';

type AcceptanceFailure = InvitationFailure | 'invalid_credentials' | 'account_missing';
type AcceptanceResult =
	| { success: true; scope: string; projectId: number | null; destination: ProjectDestination | null }
	| { success: false; failure: AcceptanceFailure };

type AcceptanceContext = Pick<HttpContext, 'auth' | 'request' | 'session'>;

@inject()
export class InvitationAcceptanceService {
	constructor(
		private membershipService: MembershipService,
		private sessionService: SessionService,
		private projectPolicy: ProjectPolicy,
	) {}

	async inspect(token: string, user: User | null) {
		const result = await this.membershipService.inspectInvitation(token, user);

		if (!result.success) {
			return result;
		}

		return {
			success: true as const,
			props: {
				token: result.invitation.token,
				email: result.invitation.email,
				scope: result.invitation.project?.name ?? 'all projects',
				mode: result.mode,
			},
		};
	}

	async accept(token: string, context: AcceptanceContext): Promise<AcceptanceResult> {
		const user = context.auth.user ?? null;
		const inspection = await this.membershipService.inspectInvitation(token, user);

		if (!inspection.success) {
			return inspection;
		}

		const { request } = context;
		const submittedMode = request.input('mode');
		const isRegistrationSubmission =
			submittedMode === 'register' || (submittedMode === undefined && request.input('name') !== undefined);

		if (isRegistrationSubmission && inspection.mode === 'login') {
			return { success: false, failure: 'account_exists' };
		}

		if (submittedMode === 'login' && inspection.mode === 'register') {
			return { success: false, failure: 'account_missing' };
		}

		const recipient = user ?? (await this.recipientFor(inspection.mode, inspection.invitation.email, request));

		if (!recipient) {
			return { success: false, failure: 'invalid_credentials' };
		}

		const accepted = await this.membershipService.acceptInvitation(token, recipient);

		if (!accepted.success) {
			return accepted;
		}

		if (!user) {
			await this.sessionService.establish(context, accepted.user);
		}

		const project = accepted.invitation.project ?? null;
		const destination = project ? await this.projectPolicy.destination(accepted.user, project) : null;

		return {
			success: true,
			scope: project?.name ?? 'all projects',
			projectId: project?.id ?? null,
			destination,
		};
	}

	private async recipientFor(mode: 'confirm' | 'login' | 'register', email: string, request: HttpContext['request']) {
		if (mode === 'login') {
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

export default InvitationAcceptanceService;
