import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import ProjectQuery from '#projects/queries/project_query';

import UpdateMembershipAction from '../actions/update_membership_action.ts';
import MembershipQuery from '../queries/membership_query.ts';
import MembershipService from '../services/membership_service.ts';
import { updateMembershipValidator } from '../validators/memberships.ts';

@inject()
export default class MembershipsController {
	constructor(
		private projectQuery: ProjectQuery,
		private updateMembershipAction: UpdateMembershipAction,
		private membershipQuery: MembershipQuery,
		private membershipService: MembershipService,
	) {}

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findOptionalBySlug(params.slug);
		const membership = await this.membershipQuery.findInScope(params.id, project);
		const data = await request.validateUsing(updateMembershipValidator);
		const result = await this.updateMembershipAction.handle(membership, project, data, user);

		if (!result.success) {
			session.flash('error', result.error);

			return response.redirect().back();
		}

		session.flash('success', 'Membership updated');

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findOptionalBySlug(params.slug);
		const membership = await this.membershipQuery.findInScope(params.id, project);

		await this.membershipService.remove(membership);

		session.flash('success', 'Membership removed');

		return response.redirect().back();
	}
}
