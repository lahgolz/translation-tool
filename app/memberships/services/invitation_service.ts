import { inject } from '@adonisjs/core';
import logger from '@adonisjs/core/services/logger';
import { urlFor } from '@adonisjs/core/services/url_builder';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import mail from '@adonisjs/mail/services/main';

import { scopeEligiblePermissions } from '#permissions/queries/permission_query';
import type Project from '#projects/models/project';
import env from '#start/env';
import User from '#users/models/user';

import InvitationNotification from '../mails/invitation_notification.ts';
import Invitation from '../models/invitation.ts';
import { InvitationQuery, invitationStatus } from '../queries/invitation_query.ts';
import type { GrantInput, ResolvedGrant } from './grant_service.ts';
import { MembershipService, type InvitationAcceptance } from './membership_service.ts';

export type { InvitationFailure } from '../queries/invitation_query.ts';
export type { InvitationAcceptance } from './membership_service.ts';

export type InviteMemberInput = GrantInput & {
	email: string;
	delivery: 'email' | 'link';
};

export type InvitationDelivery =
	| { invitationId: number; status: 'queued' }
	| { invitationId: number; status: 'link' | 'queue_failed'; url: string };

type Registration = { name: string; password: string };

@inject()
export class InvitationService {
	constructor(
		private membershipService: MembershipService,
		private invitationQuery: InvitationQuery,
	) {}

	listFor(project: Project | null) {
		const query = Invitation.query()
			.whereNull('acceptedAt')
			.preload('role')
			.preload('permissions', scopeEligiblePermissions)
			.preload('languages')
			.preload('invitedBy')
			.orderBy('createdAt', 'desc');

		return project ? query.where('projectId', project.id) : query.whereNull('projectId');
	}

	async invite(
		project: Project | null,
		data: InviteMemberInput,
		actor: User,
	): Promise<{ success: true; delivery: InvitationDelivery } | { success: false; error: string }> {
		const result = await this.membershipService.inviteFromInput({ email: data.email, project, input: data, actor });

		if (!result.success) {
			return result;
		}

		const invitation = result.invitation;

		const invitationId = invitation.id;

		if (data.delivery === 'link') {
			return { success: true, delivery: { invitationId, status: 'link', url: this.linkFor(invitation) } };
		}

		const status = await this.queueEmail(invitation);

		return {
			success: true,
			delivery:
				status === 'queued' ? { invitationId, status } : { invitationId, status, url: this.linkFor(invitation) },
		};
	}

	async create(input: { email: string; project: Project | null; grant: ResolvedGrant; invitedBy: User }) {
		return this.membershipService.createInvitation(input);
	}

	linkFor(invitation: Invitation) {
		return urlFor('invitations.show', { token: invitation.token }, { prefixUrl: env.get('APP_URL') });
	}

	async resend(invitation: Invitation) {
		const current = await Invitation.findBy('id', invitation.id);

		return current?.isPending ? this.queueEmail(current) : 'inactive';
	}

	async findByToken(token: string, client?: QueryClientContract) {
		return this.invitationQuery.findByToken(token, client);
	}

	statusOf(invitation: Invitation | null, user?: User | null) {
		return invitationStatus(invitation, user);
	}

	async accept(token: string, recipient: User | Registration): Promise<InvitationAcceptance> {
		return this.membershipService.acceptInvitation(token, recipient);
	}

	async remove(invitation: Invitation) {
		return this.membershipService.removeInvitation(invitation);
	}

	async findUserByEmail(email: string, client?: QueryClientContract) {
		return User.findBy('email', email, { client });
	}

	private async queueEmail(invitation: Invitation): Promise<'queued' | 'queue_failed'> {
		await invitation.load('project');

		try {
			await mail.sendLater(new InvitationNotification(invitation, this.linkFor(invitation)));

			return 'queued';
		} catch (error) {
			logger.error({ err: error, invitationId: invitation.id }, 'Could not queue invitation email');

			return 'queue_failed';
		}
	}
}

export default InvitationService;
