import { inject } from '@adonisjs/core';

import { hasActiveLanguages } from '#projects/lib/project_language_scope';
import type User from '#users/models/user';

import type Invitation from '../models/invitation.ts';
import { InvitationService, type InvitationFailure } from './invitation_service.ts';
import { MembershipService } from './membership_service.ts';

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
}

export default InvitationAcceptanceService;
