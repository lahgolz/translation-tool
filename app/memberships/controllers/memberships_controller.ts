import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { membershipProject } from '#permissions/middleware/project_scope';

import { MembershipQuery } from '../queries/membership_query.ts';
import { MembershipService } from '../services/membership_service.ts';
import { updateMembershipValidator } from '../validators/memberships.ts';

@inject()
export default class MembershipsController {
	constructor(
		private membershipQuery: MembershipQuery,
		private membershipService: MembershipService,
	) {}

	async update(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = membershipProject(context);
		const membership = await this.membershipQuery.findInScope(params.id, project);
		const data = await request.validateUsing(updateMembershipValidator);
		const result = await this.membershipService.updateFromInput({ membership, data, actor: user });

		if (!result.success) {
			session.flash('error', result.error);

			return response.redirect().back();
		}

		session.flash('success', 'Membership updated');

		return response.redirect().back();
	}

	async destroy(context: HttpContext) {
		const { params, auth, response, session } = context;
		const project = membershipProject(context);
		const membership = await this.membershipQuery.findInScope(params.id, project);
		const user = auth.getUserOrFail();

		await this.membershipService.remove(membership, user);

		session.flash('success', 'Membership removed');

		return response.redirect().back();
	}
}
