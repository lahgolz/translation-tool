import { errors } from '@adonisjs/auth';
import { inject } from '@adonisjs/core';
import limiter from '@adonisjs/limiter/services/main';

import { hasActiveLanguages } from '#projects/project_language_scope';
import User from '#users/models/user';

import type Invitation from '../models/invitation.ts';
import { InvitationService, type InvitationFailure } from './invitation_service.ts';
import { MembershipService } from './membership_service.ts';

const MAX_LOGIN_ATTEMPTS = 5;

@inject()
export class InvitationAcceptanceService {
	constructor(
		private invitationService: InvitationService,
		private membershipService: MembershipService,
	) {}

	async statusOf(invitation: Invitation | null, user?: User | null): Promise<InvitationFailure | null> {
		const failure = this.invitationService.statusOf(invitation, user);

		if (failure || !invitation) {
			return failure;
		}

		if (invitation.projectId !== null && invitation.languages.length > 0) {
			const codes = invitation.languages.map((language) => language.languageCode);

			if (!(await hasActiveLanguages(invitation.projectId, codes))) {
				return 'languages_unavailable';
			}
		}

		if (invitation.roleId === null && invitation.permissions.length === 0) {
			return 'grant_unavailable';
		}

		return user && (await this.membershipService.hasAccess(user, invitation.project ?? null)) ? 'already_member' : null;
	}

	async login(email: string, password: string, ip: string) {
		const loginLimiter = limiter.use({ requests: MAX_LOGIN_ATTEMPTS, duration: '1 min', blockDuration: '20 mins' });
		const key = `invitation_login_${ip}_${email}`;

		try {
			const [limitError, user] = await loginLimiter.penalize(key, async () => User.verifyCredentials(email, password));

			return limitError ? null : user;
		} catch (error) {
			if (error instanceof errors.E_INVALID_CREDENTIALS) {
				return null;
			}

			throw error;
		}
	}

	async register(email: string, name: string, password: string) {
		return User.create({ email, name, password });
	}
}

export default InvitationAcceptanceService;
