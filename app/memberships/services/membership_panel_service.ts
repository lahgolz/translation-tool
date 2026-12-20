import { inject } from '@adonisjs/core';

import { PERMISSION } from '#permissions/lib/catalogue';
import type { RoleWithPermissions } from '#permissions/services/role_service';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import InvitationTransformer from '../transformers/invitation_transformer.ts';
import MembershipTransformer from '../transformers/membership_transformer.ts';
import { GrantService } from './grant_service.ts';
import { InvitationService } from './invitation_service.ts';
import { MembershipService } from './membership_service.ts';
import { PermissionResolver } from './permission_resolver.ts';

@inject()
export class MembershipPanelService {
	// oxlint-disable-next-line max-params
	constructor(
		private grantService: GrantService,
		private invitationService: InvitationService,
		private membershipService: MembershipService,
		private permissionResolver: PermissionResolver,
	) {}

	async read(actor: User, project: Project | null, roles?: RoleWithPermissions[]) {
		const canManageMembers = await this.permissionResolver.can(actor, PERMISSION.ManageMembers, project);

		if (!canManageMembers) {
			return { memberships: [], globalMemberships: [], invitations: [], roleOptions: [], permissionOptions: [] };
		}

		const [memberships, globalMemberships, invitations, options] = await Promise.all([
			this.membershipService.listFor(project),
			project ? this.membershipService.listFor(null) : [],
			this.invitationService.listFor(project),
			this.grantService.grantOptions(actor, project, roles),
		]);

		return {
			memberships: MembershipTransformer.transform(memberships),
			globalMemberships: MembershipTransformer.transform(globalMemberships),
			invitations: InvitationTransformer.transform(invitations),
			...options,
		};
	}
}

export default MembershipPanelService;
