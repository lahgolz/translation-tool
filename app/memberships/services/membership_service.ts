import { inject } from '@adonisjs/core';
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database';

import { scopeEligiblePermissions } from '#permissions/queries/permission_query';
import { lockAssignedRole, RoleUnavailable } from '#permissions/services/role_writes';
import { InactiveProjectLanguages, lockLanguageScope } from '#projects/lib/project_language_scope';
import type Project from '#projects/models/project';
import User from '#users/models/user';

import { lockMembershipRecipient, unacceptedInvitations, withMembershipRecipient } from '../lib/recipient_writes.ts';
import Membership from '../models/membership.ts';
import { GrantService, type GrantInput, type ResolvedGrant } from './grant_service.ts';

@inject()
export class MembershipService {
	constructor(private grantService: GrantService) {}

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

	async hasAccess(user: User, project: Project | null, client?: QueryClientContract) {
		const hasGlobalAccess = await this.findFor(user, null, client);

		if (hasGlobalAccess) {
			return true;
		}

		return project ? Boolean(await this.findFor(user, project, client)) : false;
	}

	async create({
		user,
		project,
		grant,
		transaction,
	}: {
		user: User;
		project: Project | null;
		grant: ResolvedGrant;
		transaction?: TransactionClientContract;
	}): Promise<Membership> {
		if (!transaction) {
			return withMembershipRecipient(user.email, async (client) =>
				this.insert({ user, project, grant, transaction: client }),
			);
		}

		await lockMembershipRecipient(user.email, transaction);

		return this.insert({ user, project, grant, transaction });
	}

	async updateFromInput({
		membership,
		project,
		data,
		actor,
	}: {
		membership: Membership;
		project: Project | null;
		data: GrantInput;
		actor: User;
	}) {
		try {
			if (data.mode === 'permissions') {
				return await this.updateCustomGrant({ membership, project, data, actor });
			}

			const result = await this.grantService.resolve({ project, input: data, actor });

			if (result.success) {
				await this.update(membership, result.grant);
			}

			return result;
		} catch (error) {
			if (error instanceof InactiveProjectLanguages || error instanceof RoleUnavailable) {
				return { success: false as const, error: error.message };
			}

			throw error;
		}
	}

	async remove(membership: Membership) {
		const user = await User.findOrFail(membership.userId);

		await withMembershipRecipient(user.email, async (transaction) => {
			await lockLanguageScope(membership.projectId, [], transaction);

			const current = await Membership.findOrFail(membership.id, { client: transaction });

			await unacceptedInvitations(user.email, current.projectId, transaction).delete();
			await current.delete();
		});
	}

	private async insert({
		user,
		project,
		grant,
		transaction,
	}: {
		user: User;
		project: Project | null;
		grant: ResolvedGrant;
		transaction: TransactionClientContract;
	}) {
		await lockLanguageScope(project?.id ?? null, grant.languages, transaction);
		await lockAssignedRole(grant.roleId, transaction);

		const membership = await Membership.create(
			{ userId: user.id, projectId: project?.id ?? null, roleId: grant.roleId },
			{ client: transaction },
		);

		await this.syncGrant(membership, grant);

		return membership;
	}

	private async update(membership: Membership, grant: ResolvedGrant) {
		const user = await User.findOrFail(membership.userId);

		return withMembershipRecipient(user.email, async (transaction) => {
			await lockLanguageScope(membership.projectId, grant.languages, transaction);
			await lockAssignedRole(grant.roleId, transaction);

			const current = await Membership.query({ client: transaction })
				.where('id', membership.id)
				.forUpdate()
				.firstOrFail();

			return this.saveGrant({ membership: current, grant, email: user.email, transaction });
		});
	}

	private async updateCustomGrant({
		membership,
		project,
		data,
		actor,
	}: {
		membership: Membership;
		project: Project | null;
		data: GrantInput;
		actor: User;
	}) {
		const user = await User.findOrFail(membership.userId);

		return withMembershipRecipient(user.email, async (client) => {
			await lockLanguageScope(membership.projectId, [], client);

			const current = await Membership.query({ client })
				.where('id', membership.id)
				.forUpdate()
				.preload('permissions')
				.firstOrFail();
			const result = await this.grantService.resolve({
				project,
				input: data,
				actor,
				options: {
					client,
					currentPermissions: current.roleId === null ? current.permissions : [],
				},
			});

			if (result.success) {
				await this.saveGrant({ membership: current, grant: result.grant, email: user.email, transaction: client });
			}

			return result;
		});
	}

	private async saveGrant({
		membership,
		grant,
		email,
		transaction,
	}: {
		membership: Membership;
		grant: ResolvedGrant;
		email: string;
		transaction: TransactionClientContract;
	}) {
		membership.roleId = grant.roleId;

		await membership.save();
		await this.syncGrant(membership, grant);
		await unacceptedInvitations(email, membership.projectId, transaction).delete();

		return membership;
	}

	private async syncGrant(membership: Membership, grant: ResolvedGrant) {
		await membership.related('permissions').sync(grant.permissionIds);
		await membership.related('languages').query().delete();

		if (grant.languages.length > 0) {
			await membership.related('languages').createMany(grant.languages.map((languageCode) => ({ languageCode })));
		}
	}
}

export default MembershipService;
