import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { membershipProject } from '#permissions/middleware/project_scope';

import { InvitationQuery } from '../queries/invitation_query.ts';
import { InvitationService } from '../services/invitation_service.ts';
import { inviteMemberValidator } from '../validators/memberships.ts';

const HTTP_GONE = 410;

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

		session.flash('invitationDelivery', result.delivery);

		switch (result.delivery.status) {
			case 'queued': {
				session.flash('success', 'Invitation email queued');

				break;
			}

			case 'queue_failed': {
				session.flash('error', 'Invitation created, but the email could not be queued. Copy the link or retry.');

				break;
			}

			default: {
				session.flash('success', 'Invitation created. Copy the link to share it.');
			}
		}

		return response.redirect().back();
	}

	async link(context: HttpContext) {
		const { params, response } = context;
		const project = membershipProject(context);

		response.header('Cache-Control', 'no-store');

		const invitation = await this.invitationQuery.findInScope(params.id, project);
		const url = await this.invitationService.copyLink(invitation);

		if (!url) {
			return response.abort({ message: 'This invitation link is no longer active.' }, HTTP_GONE);
		}

		return response.ok({ url });
	}

	async resend(context: HttpContext) {
		const { params, auth, response, session } = context;
		const project = membershipProject(context);
		const invitation = await this.invitationQuery.findInScope(params.id, project);

		const status = await this.invitationService.resend(invitation, auth.getUserOrFail());

		switch (status) {
			case 'queued': {
				session.flash('success', 'Invitation email queued');

				break;
			}

			case 'queue_failed': {
				session.flash('error', 'Invitation email could not be queued. You can copy the link or retry.');

				break;
			}

			default: {
				session.flash('error', 'This invitation link is no longer active.');
			}
		}

		return response.redirect().back();
	}

	async destroy(context: HttpContext) {
		const { params, auth, response, session } = context;
		const project = membershipProject(context);
		const invitation = await this.invitationQuery.findInScope(params.id, project);
		const user = auth.getUserOrFail();

		if (await this.invitationService.remove(invitation, user)) {
			session.flash('success', 'Invitation removed');
		} else {
			session.flash('error', 'This invitation can no longer be removed.');
		}

		return response.redirect().back();
	}
}
