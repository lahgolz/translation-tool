import type { HttpContext } from '@adonisjs/core/http';
import { Acl } from '@holoyan/adonisjs-permissions';

import roleService from '#permissions/services/role_service';
import RoleTransformer from '#permissions/transformers/role_transformer';

import grantService from '../services/grant_service.ts';
import invitationService from '../services/invitation_service.ts';
import membershipService from '../services/membership_service.ts';
import InvitationTransformer from '../transformers/invitation_transformer.ts';
import MembershipTransformer from '../transformers/membership_transformer.ts';

export default class AdminController {
	async index({ auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const [memberships, invitations, assignableRoles, options] = await Promise.all([
			membershipService.listFor(null),
			invitationService.listFor(null),
			roleService.listAssignableRoles(),
			grantService.grantOptions(user, null),
		]);

		const rolesWithPermissions = await Promise.all(
			assignableRoles.map(async (role) => ({ role, permissions: await Acl.role(role).permissions() })),
		);

		return inertia.render('admin/index', {
			memberships: MembershipTransformer.transform(memberships),
			invitations: InvitationTransformer.transform(invitations),
			roles: RoleTransformer.transform(rolesWithPermissions),
			...options,
		});
	}
}
