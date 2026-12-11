import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { RoleService } from '#permissions/services/role_service';
import RoleTransformer from '#permissions/transformers/role_transformer';

import { MembershipPanelService } from '../services/membership_panel_service.ts';

@inject()
export default class AdminController {
	constructor(
		private roleService: RoleService,
		private membershipPanelService: MembershipPanelService,
	) {}

	async index({ auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const roles = await this.roleService.listAssignableRolesWithPermissions();
		const { memberships, invitations, roleOptions, permissionOptions } = await this.membershipPanelService.read(
			user,
			null,
			roles,
		);

		return inertia.render('admin/index', {
			memberships,
			invitations,
			roles: RoleTransformer.transform(roles),
			roleOptions,
			permissionOptions,
		});
	}
}
