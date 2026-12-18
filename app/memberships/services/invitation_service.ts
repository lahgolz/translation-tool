import { inject } from '@adonisjs/core';
import logger from '@adonisjs/core/services/logger';
import { urlFor } from '@adonisjs/core/services/url_builder';
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database';
import mail from '@adonisjs/mail/services/main';
import { DateTime } from 'luxon';
import { randomBytes } from 'node:crypto';

import { scopeEligiblePermissions } from '#permissions/queries/permission_query';
import { lockAssignedRole, RoleUnavailable } from '#permissions/services/role_writes';
import { InactiveProjectLanguages, lockLanguageScope } from '#projects/lib/project_language_scope';
import type Project from '#projects/models/project';
import env from '#start/env';
import User from '#users/models/user';

import { unacceptedInvitations, withMembershipRecipient } from '../lib/recipient_writes.ts';
import InvitationNotification from '../mails/invitation_notification.ts';
import Invitation from '../models/invitation.ts';
import type Membership from '../models/membership.ts';
import { GrantService, type GrantInput, type ResolvedGrant } from './grant_service.ts';
import { MembershipService } from './membership_service.ts';

const TOKEN_BYTES = 32;
const INVITATION_TTL_DAYS = 7;

class RecipientAlreadyMember extends Error {
	constructor(project: Project | null) {
		super(
			project ? 'This person is already a member of this project' : 'This person is already a member of all projects',
		);
	}
}

export type InviteMemberInput = GrantInput & {
	email: string;
	delivery: 'email' | 'link';
};

export type InvitationFailure =
	| 'not_found'
	| 'expired'
	| 'accepted'
	| 'wrong_account'
	| 'account_exists'
	| 'already_member'
	| 'languages_unavailable'
	| 'grant_unavailable';
export type InvitationAcceptance =
	| { success: true; invitation: Invitation; membership: Membership; user: User }
	| { success: false; failure: InvitationFailure };

export type InvitationDelivery =
	| { invitationId: number; status: 'queued' }
	| { invitationId: number; status: 'link' | 'queue_failed'; url: string };

type Registration = { name: string; password: string };

@inject()
export class InvitationService {
	constructor(
		private membershipService: MembershipService,
		private grantService: GrantService,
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
		const result = await this.grantService.resolve({ project, input: data, actor });

		if (!result.success) {
			return result;
		}

		let invitation: Invitation;

		try {
			invitation = await this.create({ email: data.email, project, grant: result.grant, invitedBy: actor });
		} catch (error) {
			if (
				error instanceof RecipientAlreadyMember ||
				error instanceof InactiveProjectLanguages ||
				error instanceof RoleUnavailable
			) {
				return { success: false, error: error.message };
			}

			throw error;
		}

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
		return withMembershipRecipient(input.email, async (transaction) => {
			const invitedUser = await this.findUserByEmail(input.email, transaction);

			if (invitedUser && (await this.membershipService.hasAccess(invitedUser, input.project, transaction))) {
				throw new RecipientAlreadyMember(input.project);
			}

			await lockLanguageScope(input.project?.id ?? null, input.grant.languages, transaction);
			await lockAssignedRole(input.grant.roleId, transaction);

			await unacceptedInvitations(input.email, input.project?.id ?? null, transaction).delete();

			const invitation = await Invitation.create(
				{
					email: input.email,
					projectId: input.project?.id ?? null,
					roleId: input.grant.roleId,
					token: this.generateToken(),
					expiresAt: DateTime.now().plus({ days: INVITATION_TTL_DAYS }),
					invitedByUserId: input.invitedBy.id,
				},
				{ client: transaction },
			);

			await invitation.related('permissions').sync(input.grant.permissionIds);

			if (input.grant.languages.length > 0) {
				await invitation
					.related('languages')
					.createMany(input.grant.languages.map((languageCode) => ({ languageCode })));
			}

			return invitation;
		});
	}

	linkFor(invitation: Invitation) {
		return urlFor('invitations.show', { token: invitation.token }, { prefixUrl: env.get('APP_URL') });
	}

	async resend(invitation: Invitation) {
		const current = await Invitation.findBy('id', invitation.id);

		return current?.isPending ? this.queueEmail(current) : 'inactive';
	}

	async findByToken(token: string, client?: QueryClientContract) {
		const query = client ? Invitation.query({ client }) : Invitation.query();

		return query
			.where('token', token)
			.preload('project')
			.preload('role')
			.preload('permissions', scopeEligiblePermissions)
			.preload('languages')
			.first();
	}

	statusOf(invitation: Invitation | null, user?: User | null): InvitationFailure | null {
		if (!invitation) {
			return 'not_found';
		}

		if (invitation.isAccepted) {
			return 'accepted';
		}

		if (invitation.isExpired) {
			return 'expired';
		}

		if (user && user.email !== invitation.email) {
			return 'wrong_account';
		}

		return null;
	}

	async accept(token: string, recipient: User | Registration): Promise<InvitationAcceptance> {
		const pending = await Invitation.query().select('email').where('token', token).first();

		if (!pending) {
			return { success: false, failure: 'not_found' };
		}

		return withMembershipRecipient(pending.email, async (transaction) => {
			const invitation = await this.findByToken(token, transaction);
			const user = recipient instanceof User ? recipient : null;
			const failure = this.statusOf(invitation, user);

			if (failure || !invitation) {
				return { success: false, failure: failure ?? 'not_found' };
			}

			const grant: ResolvedGrant = {
				roleId: invitation.roleId === null ? null : Number(invitation.roleId),
				permissionIds: invitation.permissions.map((permission) => Number(permission.id)),
				languages: invitation.languages.map((language) => language.languageCode),
			};
			const grantFailure = await this.lockInvitationGrant(invitation.projectId, grant, transaction);

			if (grantFailure) {
				return { success: false, failure: grantFailure };
			}

			const project = invitation.project ?? null;

			if (user && (await this.membershipService.hasAccess(user, project, transaction))) {
				return { success: false, failure: 'already_member' };
			}

			if (!user && (await this.findUserByEmail(invitation.email, transaction))) {
				return { success: false, failure: 'account_exists' };
			}

			const claimFailure = await this.claim(invitation, transaction);

			if (claimFailure) {
				return { success: false, failure: claimFailure };
			}

			const account =
				recipient instanceof User
					? recipient
					: await User.create(
							{ email: invitation.email, name: recipient.name, password: recipient.password },
							{ client: transaction },
						);
			const membership = await this.membershipService.create({ user: account, project, grant, transaction });

			return { success: true, invitation, membership, user: account };
		});
	}

	async remove(invitation: Invitation) {
		return withMembershipRecipient(invitation.email, async (transaction) => {
			const removed = await unacceptedInvitations(invitation.email, invitation.projectId, transaction)
				.where('id', invitation.id)
				.delete()
				.returning('id');

			return removed.length > 0;
		});
	}

	async findUserByEmail(email: string, client?: QueryClientContract) {
		return User.findBy('email', email, { client });
	}

	private async lockInvitationGrant(
		projectId: number | null,
		grant: ResolvedGrant,
		transaction: TransactionClientContract,
	): Promise<InvitationFailure | null> {
		try {
			await lockLanguageScope(projectId, grant.languages, transaction);
			await lockAssignedRole(grant.roleId, transaction);
		} catch (error) {
			if (error instanceof RoleUnavailable) {
				return 'grant_unavailable';
			}

			if (error instanceof InactiveProjectLanguages) {
				return 'languages_unavailable';
			}

			throw error;
		}

		return grant.roleId === null && grant.permissionIds.length === 0 ? 'grant_unavailable' : null;
	}

	private async claim(invitation: Invitation, transaction: TransactionClientContract) {
		const acceptedAt = DateTime.now();
		const claimed = await transaction
			.knexQuery()
			.table('invitations')
			.where('id', invitation.id)
			.whereNull('accepted_at')
			.where('expires_at', '>=', acceptedAt.toSQL())
			.update({ accepted_at: acceptedAt.toSQL() })
			.returning<{ id: number }[]>('id');

		if (claimed.length === 0) {
			const current = await Invitation.findBy('id', invitation.id, { client: transaction });

			return this.statusOf(current) ?? 'accepted';
		}

		invitation.acceptedAt = acceptedAt;

		return null;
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

	private generateToken() {
		return randomBytes(TOKEN_BYTES).toString('hex');
	}
}

export default InvitationService;
