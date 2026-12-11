import { inject } from '@adonisjs/core';
import { urlFor } from '@adonisjs/core/services/url_builder';
import database from '@adonisjs/lucid/services/db';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import mail from '@adonisjs/mail/services/main';
import { DateTime } from 'luxon';
import { randomBytes } from 'node:crypto';

import { lockAssignedRole, RoleUnavailable } from '#permissions/services/role_writes';
import type Project from '#projects/models/project';
import { InactiveProjectLanguages, lockLanguageScope } from '#projects/project_language_scope';
import env from '#start/env';
import User from '#users/models/user';

import InvitationNotification from '../mails/invitation_notification.ts';
import Invitation from '../models/invitation.ts';
import { GrantService, type GrantInput, type ResolvedGrant } from './grant_service.ts';
import { MembershipService } from './membership_service.ts';

const TOKEN_BYTES = 32;
const INVITATION_TTL_DAYS = 7;

export type InviteMemberInput = GrantInput & {
	email: string;
	delivery: 'email' | 'link';
};

export type InvitationFailure =
	| 'not_found'
	| 'expired'
	| 'accepted'
	| 'wrong_account'
	| 'already_member'
	| 'languages_unavailable'
	| 'grant_unavailable';
export type InvitationAcceptance =
	| { success: true; invitation: Invitation; membership: Awaited<ReturnType<MembershipService['createOrUpdate']>> }
	| { success: false; failure: InvitationFailure };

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
			.preload('permissions')
			.preload('languages')
			.preload('invitedBy')
			.orderBy('createdAt', 'desc');

		return project ? query.where('projectId', project.id) : query.whereNull('projectId');
	}

	async invite(project: Project | null, data: InviteMemberInput, actor: User) {
		const invitedUser = await this.findUserByEmail(data.email);
		const hasAccess = invitedUser ? await this.membershipService.hasAccess(invitedUser, project) : false;

		if (hasAccess) {
			return {
				success: false,
				error: project
					? 'This person is already a member of this project'
					: 'This person is already a member of all projects',
			};
		}

		const result = await this.grantService.resolve(project, data, actor);

		if (!result.success) {
			return result;
		}

		try {
			const invitation = await this.create({ email: data.email, project, grant: result.grant, invitedBy: actor });

			if (data.delivery === 'email') {
				await this.sendEmail(invitation);
			}

			return { success: true as const, invitation, delivery: data.delivery };
		} catch (error) {
			if (error instanceof InactiveProjectLanguages || error instanceof RoleUnavailable) {
				return { success: false as const, error: error.message };
			}

			throw error;
		}
	}

	async create(input: { email: string; project: Project | null; grant: ResolvedGrant; invitedBy: User }) {
		return database.transaction(async (transaction) => {
			await lockLanguageScope(input.project?.id ?? null, input.grant.languages, transaction);
			await lockAssignedRole(input.grant.roleId, transaction);

			const siblingQuery = Invitation.query({ client: transaction })
				.where('email', input.email)
				.whereNull('acceptedAt');
			const sibling = input.project
				? siblingQuery.where('projectId', input.project.id)
				: siblingQuery.whereNull('projectId');

			await sibling.delete();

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

	async sendEmail(invitation: Invitation) {
		await invitation.load('project');
		await mail.sendLater(new InvitationNotification(invitation, this.linkFor(invitation)));
	}

	async findByToken(token: string, client?: QueryClientContract) {
		const query = client ? Invitation.query({ client }) : Invitation.query();

		return query
			.where('token', token)
			.preload('project')
			.preload('role')
			.preload('permissions')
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

	async accept(token: string, user: User): Promise<InvitationAcceptance> {
		return database.transaction(async (transaction) => {
			const invitation = await this.findByToken(token, transaction);
			const failure = this.statusOf(invitation, user);

			if (failure || !invitation) {
				return { success: false, failure: failure ?? 'not_found' };
			}

			const languages = invitation.languages.map((language) => language.languageCode);

			try {
				await lockLanguageScope(invitation.projectId, languages, transaction);
				await lockAssignedRole(invitation.roleId === null ? null : Number(invitation.roleId), transaction);
			} catch (error) {
				if (error instanceof RoleUnavailable) {
					return { success: false, failure: 'grant_unavailable' };
				}

				if (error instanceof InactiveProjectLanguages) {
					return { success: false, failure: 'languages_unavailable' };
				}

				throw error;
			}

			if (invitation.roleId === null && invitation.permissions.length === 0) {
				return { success: false, failure: 'grant_unavailable' };
			}

			const hasAccess = await this.membershipService.hasAccess(user, invitation.project ?? null, transaction);

			if (hasAccess) {
				return { success: false, failure: 'already_member' };
			}

			const acceptedAt = DateTime.now();
			const claimResult: unknown = await transaction
				.from('invitations')
				.where('id', invitation.id)
				.whereNull('accepted_at')
				.where('expires_at', '>=', acceptedAt.toSQL())
				.update({ accepted_at: acceptedAt.toSQL() })
				.returning('id');
			const isClaimed = (Array.isArray(claimResult) ? claimResult.length : Number(claimResult)) === 1;

			if (!isClaimed) {
				const current = await Invitation.findBy('id', invitation.id, { client: transaction });

				return { success: false, failure: this.statusOf(current, user) ?? 'accepted' };
			}

			const grant: ResolvedGrant = {
				roleId: invitation.roleId === null ? null : Number(invitation.roleId),
				permissionIds: invitation.permissions.map((permission) => Number(permission.id)),
				languages,
			};

			const membership = await this.membershipService.createOrUpdate(
				user,
				invitation.project ?? null,
				grant,
				transaction,
			);

			invitation.acceptedAt = acceptedAt;

			return { success: true, invitation, membership };
		});
	}

	async remove(invitation: Invitation) {
		await invitation.delete();
	}

	async findUserByEmail(email: string) {
		return User.findBy('email', email);
	}

	private generateToken() {
		return randomBytes(TOKEN_BYTES).toString('hex');
	}
}

export default InvitationService;
