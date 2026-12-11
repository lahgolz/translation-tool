import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { membershipProject } from '#permissions/middleware/project_scope';

import { InvitationQuery } from '../queries/invitation_query.ts';
import { InvitationService } from '../services/invitation_service.ts';
import { inviteMemberValidator } from '../validators/memberships.ts';

@inject()
export default class InvitationsController {
	constructor(
		private invitationQuery: InvitationQuery,
		private invitationService: InvitationService,
	) {}

	async store(context: HttpContext) {
		const { request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = membershipProject(context);
		const data = await request.validateUsing(inviteMemberValidator);
		const result = await this.invitationService.invite(project, data, user);

		if (!result.success) {
			session.flash('error', result.error);

			return response.redirect().back();
		}

		session.flash(
			'success',
			result.delivery === 'email' ? 'Invitation email sent' : 'Invitation created. Copy the link to share it.',
		);

		return response.redirect().back();
	}

	async resend(context: HttpContext) {
		const { params, response, session } = context;
		const project = membershipProject(context);
		const invitation = await this.invitationQuery.findInScope(params.id, project);

		await this.invitationService.sendEmail(invitation);

		session.flash('success', 'Invitation email sent');

		return response.redirect().back();
	}

	async destroy(context: HttpContext) {
		const { params, response, session } = context;
		const project = membershipProject(context);
		const invitation = await this.invitationQuery.findInScope(params.id, project);

		await this.invitationService.remove(invitation);

		session.flash('success', 'Invitation removed');

		return response.redirect().back();
	}
}
