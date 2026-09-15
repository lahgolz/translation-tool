import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import ProjectQuery from '#projects/queries/project_query';

import InviteMemberAction from '../actions/invite_member_action.ts';
import InvitationQuery from '../queries/invitation_query.ts';
import InvitationService from '../services/invitation_service.ts';
import { inviteMemberValidator } from '../validators/memberships.ts';

@inject()
export default class InvitationsController {
	constructor(
		private projectQuery: ProjectQuery,
		private inviteMemberAction: InviteMemberAction,
		private invitationQuery: InvitationQuery,
		private invitationService: InvitationService,
	) {}

	async store({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findOptionalBySlug(params.slug);
		const data = await request.validateUsing(inviteMemberValidator);
		const result = await this.inviteMemberAction.handle(project, data, user);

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

	async resend({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findOptionalBySlug(params.slug);
		const invitation = await this.invitationQuery.findInScope(params.id, project);

		await this.invitationService.sendEmail(invitation);

		session.flash('success', 'Invitation email sent');

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findOptionalBySlug(params.slug);
		const invitation = await this.invitationQuery.findInScope(params.id, project);

		await this.invitationService.remove(invitation);

		session.flash('success', 'Invitation removed');

		return response.redirect().back();
	}
}
