import { inject } from '@adonisjs/core';

import type User from '#users/models/user';

import type Invitation from '../models/invitation.ts';
import { GrantService } from './grant_service.ts';
import { InvitationService, type InvitationFailure } from './invitation_service.ts';
import { MembershipService } from './membership_service.ts';

@inject()
export class InvitationAcceptanceService {
	constructor(
		private invitationService: InvitationService,
		private membershipService: MembershipService,
		private grantService: GrantService,
	) {}

	async statusOf(invitation: Invitation | null, user?: User | null): Promise<InvitationFailure | null> {
		const failure = this.invitationService.statusOf(invitation, user);

		if (failure || !invitation) {
			return failure;
		}

		const result = await this.grantService.invitationGrant(invitation);

		if (!result.success) {
			return result.failure;
		}

		return user && (await this.membershipService.hasAccess(user, invitation.project ?? null)) ? 'already_member' : null;
	}
}

export default InvitationAcceptanceService;
