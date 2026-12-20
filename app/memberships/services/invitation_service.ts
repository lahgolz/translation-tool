import { inject } from '@adonisjs/core';
import logger from '@adonisjs/core/services/logger';
import { urlFor } from '@adonisjs/core/services/url_builder';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import mail from '@adonisjs/mail/services/main';

import { DomainEventService } from '#common/services/domain_event_service';
import { scopeEligiblePermissions } from '#permissions/queries/permission_query';
import type Project from '#projects/models/project';
import env from '#start/env';
import type User from '#users/models/user';

import { invitationEvent, storedGrant } from '../lib/membership_events.ts';
import { withMembershipRecipients } from '../lib/recipient_writes.ts';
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
		private domainEvents: DomainEventService,
	) {}

	listFor(project: Project | null) {
		const query = Invitation.query()
			.select('id', 'email', 'projectId', 'roleId', 'invitedByUserId', 'expiresAt', 'acceptedAt', 'createdAt')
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

		const delivery = await this.deliver(result.invitation, data.delivery);

		return delivery
			? { success: true, delivery }
			: { success: false, error: 'This invitation link is no longer active.' };
	}

	async create(input: { email: string; project: Project | null; grant: ResolvedGrant; invitedBy: User }) {
		return this.membershipService.createInvitation(input);
	}

	linkFor(invitation: Invitation) {
		return urlFor('invitations.show', { token: invitation.token }, { prefixUrl: env.get('APP_URL') });
	}

	async copyLink(invitation: Invitation) {
		const delivery = await this.deliver(invitation, 'link');

		return delivery?.status === 'link' ? delivery.url : null;
	}

	async resend(invitation: Invitation, actor: User) {
		const delivery = await this.deliver(invitation, 'email', actor);

		return delivery?.status === 'queued' || delivery?.status === 'queue_failed' ? delivery.status : 'inactive';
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

	async remove(invitation: Invitation, actor: User) {
		return this.membershipService.removeInvitation(invitation, actor);
	}

	private async deliver(
		invitation: Invitation,
		method: 'email' | 'link',
		resendActor?: User,
	): Promise<InvitationDelivery | null> {
		return withMembershipRecipients([invitation.email], async (transaction) => {
			const current = await Invitation.findBy('id', invitation.id, { client: transaction });

			if (!current?.isPending) {
				return null;
			}

			const invitationId = current.id;
			const url = this.linkFor(current);

			if (method === 'link') {
				return { invitationId, status: 'link', url };
			}

			const status = await this.queueEmail(current, url);

			if (status === 'queued' && resendActor) {
				await current.load('permissions');
				await current.load('languages');
				await this.domainEvents.record(
					invitationEvent(current, {
						actorId: resendActor.id,
						eventType: 'membership.invitation_resent',
						summary: 'Invitation email queued again',
						grant: storedGrant(current),
						delivery: 'queued',
					}),
					transaction,
				);
			}

			return status === 'queued' ? { invitationId, status } : { invitationId, status, url };
		});
	}

	private async queueEmail(invitation: Invitation, url: string): Promise<'queued' | 'queue_failed'> {
		await invitation.load('project');

		try {
			await mail.sendLater(new InvitationNotification(invitation, url));

			return 'queued';
		} catch (error) {
			logger.error({ err: error, invitationId: invitation.id }, 'Could not queue invitation email');

			return 'queue_failed';
		}
	}
}

export default InvitationService;
