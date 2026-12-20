import { inject } from '@adonisjs/core';
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { DomainEventService } from '#common/services/domain_event_service';
import { scopeEligiblePermissions } from '#permissions/queries/permission_query';
import type Project from '#projects/models/project';
import User from '#users/models/user';

import { invitationEvent, normalizeGrant, storedGrant } from '../lib/membership_events.ts';
import { lockGrantScope, unacceptedInvitations, withMembershipRecipients } from '../lib/recipient_writes.ts';
import Invitation from '../models/invitation.ts';
import Membership from '../models/membership.ts';
import { invitationStatus, InvitationQuery, type InvitationFailure } from '../queries/invitation_query.ts';
import { GrantService, type GrantInput, type ResolvedGrant } from './grant_service.ts';
import { PermissionResolver } from './permission_resolver.ts';

const TOKEN_BYTES = 32;
const INVITATION_TTL_DAYS = 7;

class RecipientAlreadyMember extends Error {
	constructor(project: Project | null) {
		super(
			project ? 'This person is already a member of this project' : 'This person is already a member of all projects',
		);
	}
}

type Registration = { name: string; password: string };
type InvitationGrant = { email: string; project: Project | null; grant: ResolvedGrant; invitedBy: User };

export type InvitationAcceptance =
	| { success: true; invitation: Invitation; membership: Membership; user: User }
	| { success: false; failure: InvitationFailure };

type InvitationEligibility =
	| { success: true; invitation: Invitation; mode: 'confirm' | 'login' | 'register'; grant: ResolvedGrant }
	| { success: false; failure: InvitationFailure };

@inject()
export class MembershipService {
	// oxlint-disable-next-line max-params
	constructor(
		private grantService: GrantService,
		private invitationQuery: InvitationQuery,
		private permissionResolver: PermissionResolver,
		private domainEvents: DomainEventService,
	) {}

	listFor(project: Project | null) {
		const query = Membership.query()
			.preload('user')
			.preload('role')
			.preload('permissions', scopeEligiblePermissions)
			.preload('languages')
			.orderBy('createdAt', 'desc');

		return project ? query.where('projectId', project.id) : query.whereNull('projectId');
	}

	async findFor(user: User, project: Project | null, client?: QueryClientContract) {
		const query = client ? Membership.query({ client }) : Membership.query();

		query.where('userId', user.id);

		return (project ? query.where('projectId', project.id) : query.whereNull('projectId')).first();
	}

	async inspectInvitation(token: string, user: User | null) {
		const invitation = await this.invitationQuery.findByToken(token);

		return this.evaluateInvitation(invitation, user);
	}

	async create({ user, project, grant }: { user: User; project: Project | null; grant: ResolvedGrant }) {
		return withMembershipRecipients([user.email], async (transaction) => {
			await lockGrantScope(project?.id ?? null, transaction);

			const validated = await this.grantService.validateStoredGrant({
				grant,
				projectId: project?.id ?? null,
				client: transaction,
			});

			return this.insertMembership({ user, projectId: project?.id ?? null, grant: validated, transaction });
		});
	}

	async updateFromInput({ membership, data, actor }: { membership: Membership; data: GrantInput; actor: User }) {
		const user = await User.findOrFail(membership.userId);

		return withMembershipRecipients([actor.email, user.email], async (transaction) => {
			const project = await lockGrantScope(membership.projectId, transaction);

			const current = await Membership.query({ client: transaction })
				.where('id', membership.id)
				.forUpdate()
				.preload('permissions')
				.preload('languages')
				.firstOrFail();
			const result = await this.grantService.resolve({
				project,
				input: data,
				actor,
				write: {
					client: transaction,
					currentPermissions: current.roleId === null ? current.permissions : [],
				},
			});

			if (result.success) {
				const previousGrant = storedGrant(current);
				const grant = normalizeGrant(result.grant);

				current.roleId = grant.roleId;

				await current.save();
				await this.syncGrant(current.related('permissions'), current.related('languages'), result.grant);
				await this.revokeInvitations(
					{
						email: user.email,
						projectId: current.projectId,
						actorId: actor.id,
						recipientUserId: user.id,
						reason: 'membership_changed',
					},
					transaction,
				);

				if (!isDeepStrictEqual(previousGrant, grant)) {
					await this.domainEvents.record(
						{
							projectId: current.projectId,
							actorId: actor.id,
							eventType: 'membership.changed',
							entityType: 'membership',
							entityId: current.id,
							summary: 'Membership changed',
							metadata: { userId: user.id, email: user.email, previousGrant, grant },
						},
						transaction,
					);
				}
			}

			return result;
		});
	}

	async remove(membership: Membership, actor: User) {
		const user = await User.findOrFail(membership.userId);

		await withMembershipRecipients([user.email], async (transaction) => {
			await lockGrantScope(membership.projectId, transaction);

			const current = await Membership.query({ client: transaction })
				.where('id', membership.id)
				.preload('permissions')
				.preload('languages')
				.firstOrFail();
			const grant = storedGrant(current);

			await this.revokeInvitations(
				{
					email: user.email,
					projectId: current.projectId,
					actorId: actor.id,
					recipientUserId: user.id,
					reason: 'membership_removed',
				},
				transaction,
			);
			await current.delete();
			await this.domainEvents.record(
				{
					projectId: current.projectId,
					actorId: actor.id,
					eventType: 'membership.removed',
					entityType: 'membership',
					entityId: current.id,
					summary: 'Membership removed',
					metadata: { userId: user.id, email: user.email, grant },
				},
				transaction,
			);
		});
	}

	async createInvitation(input: InvitationGrant) {
		return withMembershipRecipients([input.email], async (transaction) => {
			await lockGrantScope(input.project?.id ?? null, transaction);

			const grant = await this.grantService.validateStoredGrant({
				grant: input.grant,
				projectId: input.project?.id ?? null,
				client: transaction,
			});

			return this.insertInvitation({ ...input, grant }, transaction);
		});
	}

	async inviteFromInput({
		email,
		project,
		input,
		actor,
	}: {
		email: string;
		project: Project | null;
		input: GrantInput;
		actor: User;
	}): Promise<{ success: true; invitation: Invitation } | { success: false; error: string }> {
		try {
			return await withMembershipRecipients([actor.email, email], async (transaction) => {
				await lockGrantScope(project?.id ?? null, transaction);

				const result = await this.grantService.resolve({ project, input, actor, write: { client: transaction } });

				if (!result.success) {
					return result;
				}

				const invitation = await this.insertInvitation(
					{ email, project, grant: result.grant, invitedBy: actor },
					transaction,
				);

				return { success: true, invitation };
			});
		} catch (error) {
			if (error instanceof RecipientAlreadyMember) {
				return { success: false, error: error.message };
			}

			throw error;
		}
	}

	async acceptInvitation(token: string, recipient: User | Registration): Promise<InvitationAcceptance> {
		const pending = await Invitation.query().select('email').where('token', token).first();

		if (!pending) {
			return { success: false, failure: 'not_found' };
		}

		const accepted = await withMembershipRecipients<InvitationAcceptance>([pending.email], async (transaction) => {
			const invitation = await this.invitationQuery.findByToken(token, transaction);
			const user = recipient instanceof User ? recipient : null;
			const failure = invitationStatus(invitation, user);

			if (failure || !invitation) {
				return { success: false, failure: failure ?? 'not_found' };
			}

			await lockGrantScope(invitation.projectId, transaction);

			const result = await this.evaluateInvitation(invitation, user, transaction);

			if (!result.success) {
				return result;
			}

			if (!user && result.mode === 'login') {
				return { success: false, failure: 'account_exists' };
			}

			const claimFailure = await this.claimInvitation(invitation, transaction);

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
			const membership = await this.insertMembership({
				user: account,
				projectId: invitation.projectId,
				grant: result.grant,
				transaction,
			});

			await this.domainEvents.record(
				{
					projectId: membership.projectId,
					actorId: account.id,
					eventType: 'membership.accepted',
					entityType: 'membership',
					entityId: membership.id,
					summary: 'Invitation accepted',
					metadata: {
						userId: account.id,
						email: invitation.email,
						invitationId: invitation.id,
						invitedByUserId: invitation.invitedByUserId,
						grant: normalizeGrant(result.grant),
					},
				},
				transaction,
			);

			return { success: true, invitation, membership, user: account };
		});

		if (accepted.success) {
			this.permissionResolver.refresh(accepted.user);
		}

		return accepted;
	}

	async removeInvitation(invitation: Invitation, actor: User) {
		return withMembershipRecipients([invitation.email], async (transaction) =>
			this.revokeInvitations(
				{
					email: invitation.email,
					projectId: invitation.projectId,
					invitationId: invitation.id,
					actorId: actor.id,
					reason: 'removed',
				},
				transaction,
			),
		);
	}

	private async revokeInvitations(
		{
			email,
			projectId,
			invitationId,
			actorId,
			recipientUserId,
			reason,
		}: {
			email: string;
			projectId: number | null;
			invitationId?: number;
			actorId: number;
			recipientUserId?: number;
			reason: 'superseded' | 'membership_changed' | 'membership_removed' | 'removed';
		},
		transaction: TransactionClientContract,
	) {
		const query = unacceptedInvitations(email, projectId, transaction);

		if (invitationId !== undefined) {
			query.where('id', invitationId);
		}

		const invitations = await query.forUpdate().preload('permissions').preload('languages');

		if (invitations.length === 0) {
			return false;
		}

		const removed = await transaction
			.knexQuery()
			.table('invitations')
			.whereIn(
				'id',
				invitations.map(({ id }) => id),
			)
			.whereNull('accepted_at')
			.delete();

		if (removed !== invitations.length) {
			throw new Error('Invitations changed during revocation.');
		}

		await this.domainEvents.recordMany(
			invitations.map((invitation) =>
				invitationEvent(invitation, {
					actorId,
					eventType: 'membership.invitation_revoked',
					summary: 'Invitation revoked',
					grant: storedGrant(invitation),
					recipientUserId,
					reason,
					wasExpired: invitation.isExpired,
				}),
			),
			transaction,
		);

		return true;
	}

	private async evaluateInvitation(
		invitation: Invitation | null,
		user: User | null,
		client?: QueryClientContract,
	): Promise<InvitationEligibility> {
		const failure = invitationStatus(invitation, user);

		if (failure || !invitation) {
			return { success: false, failure: failure ?? 'not_found' };
		}

		const result = await this.grantService.invitationGrant(invitation, client);

		if (!result.success) {
			return result;
		}

		if (user && (await this.findFor(user, invitation.project ?? null, client))) {
			return { success: false, failure: 'already_member' };
		}

		if (user) {
			return { success: true, invitation, mode: 'confirm', grant: result.grant };
		}

		const mode = (await User.findByEmail(invitation.email, client)) ? 'login' : 'register';

		return { success: true, invitation, mode, grant: result.grant };
	}

	private async insertInvitation(
		{ email, project, grant, invitedBy }: InvitationGrant,
		transaction: TransactionClientContract,
	) {
		const invitedUser = await User.findByEmail(email, transaction);

		if (invitedUser && (await this.findFor(invitedUser, project, transaction))) {
			throw new RecipientAlreadyMember(project);
		}

		await this.revokeInvitations(
			{
				email,
				projectId: project?.id ?? null,
				actorId: invitedBy.id,
				recipientUserId: invitedUser?.id,
				reason: 'superseded',
			},
			transaction,
		);

		const invitation = await Invitation.create(
			{
				email,
				projectId: project?.id ?? null,
				roleId: grant.roleId,
				token: randomBytes(TOKEN_BYTES).toString('hex'),
				expiresAt: DateTime.now().plus({ days: INVITATION_TTL_DAYS }),
				invitedByUserId: invitedBy.id,
			},
			{ client: transaction },
		);

		await this.syncGrant(invitation.related('permissions'), invitation.related('languages'), grant);
		await this.domainEvents.record(
			invitationEvent(invitation, {
				actorId: invitedBy.id,
				eventType: 'membership.invited',
				summary: 'Member invited',
				grant,
				recipientUserId: invitedUser?.id,
			}),
			transaction,
		);

		return invitation;
	}

	private async insertMembership({
		user,
		projectId,
		grant,
		transaction,
	}: {
		user: User;
		projectId: number | null;
		grant: ResolvedGrant;
		transaction: TransactionClientContract;
	}) {
		const membership = await Membership.create(
			{ userId: user.id, projectId, roleId: grant.roleId },
			{ client: transaction },
		);

		await this.syncGrant(membership.related('permissions'), membership.related('languages'), grant);

		return membership;
	}

	private async syncGrant(
		permissions: Membership['permissions']['client'],
		languages: Membership['languages']['client'] | Invitation['languages']['client'],
		grant: ResolvedGrant,
	) {
		await permissions.sync(grant.permissionIds);
		await languages.query().delete();

		if (grant.languages.length > 0) {
			await languages.createMany(grant.languages.map((languageCode) => ({ languageCode })));
		}
	}

	private async claimInvitation(invitation: Invitation, transaction: TransactionClientContract) {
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

			return invitationStatus(current) ?? 'accepted';
		}

		invitation.acceptedAt = acceptedAt;

		return null;
	}
}

export default MembershipService;
