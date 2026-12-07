import { inject } from '@adonisjs/core';

import { RoleService } from '#permissions/services/role_service';
import type User from '#users/models/user';

import { GrantService } from './grant_service.ts';
import { InvitationService } from './invitation_service.ts';
import { MembershipService } from './membership_service.ts';

@inject()
export class AdminPageService {
	constructor(
		private roleService: RoleService,
		private grantService: GrantService,
		private invitationService: InvitationService,
		private membershipService: MembershipService,
	) {}

	async index(actor: User) {
		const [memberships, invitations, roles, options] = await Promise.all([
			this.membershipService.listFor(null),
			this.invitationService.listFor(null),
			this.roleService.listAssignableRolesWithPermissions(),
			this.grantService.grantOptions(actor, null),
		]);

		return { memberships, invitations, roles, options };
	}
}

export default AdminPageService;
