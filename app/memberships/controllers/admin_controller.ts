import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import RoleTransformer from '#permissions/transformers/role_transformer';

import { AdminPageService } from '../services/admin_page_service.ts';
import InvitationTransformer from '../transformers/invitation_transformer.ts';
import MembershipTransformer from '../transformers/membership_transformer.ts';

@inject()
export default class AdminController {
	constructor(private adminPageService: AdminPageService) {}

	async index({ auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const { memberships, invitations, roles, options } = await this.adminPageService.index(user);

		return inertia.render('admin/index', {
			memberships: MembershipTransformer.transform(memberships),
			invitations: InvitationTransformer.transform(invitations),
			roles: RoleTransformer.transform(roles),
			...options,
		});
	}
}
