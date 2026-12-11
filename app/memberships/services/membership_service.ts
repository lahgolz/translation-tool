import { inject } from '@adonisjs/core';
import database from '@adonisjs/lucid/services/db';
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database';

import { lockAssignedRole, RoleUnavailable } from '#permissions/services/role_writes';
import type Project from '#projects/models/project';
import { InactiveProjectLanguages, lockLanguageScope } from '#projects/project_language_scope';
import User from '#users/models/user';

import Invitation from '../models/invitation.ts';
import Membership from '../models/membership.ts';
import { GrantService, type GrantInput, type ResolvedGrant } from './grant_service.ts';

@inject()
export class MembershipService {
	constructor(private grantService: GrantService) {}

	listFor(project: Project | null) {
		const query = Membership.query()
			.preload('user')
			.preload('role')
			.preload('permissions')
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

	async create(
		user: User,
		project: Project | null,
		grant: ResolvedGrant,
		transaction?: TransactionClientContract,
	): Promise<Membership> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.create(user, project, grant, databaseTransaction),
			);
		}

		await lockLanguageScope(project?.id ?? null, grant.languages, transaction);
		await lockAssignedRole(grant.roleId, transaction);

		const membership = await Membership.create(
			{ userId: user.id, projectId: project?.id ?? null, roleId: grant.roleId },
			{ client: transaction },
		);

		await this.syncGrant(membership, grant);

		return membership;
	}

	async update(
		membership: Membership,
		grant: ResolvedGrant,
		transaction?: TransactionClientContract,
	): Promise<Membership> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) => this.update(membership, grant, databaseTransaction));
		}

		await lockLanguageScope(membership.projectId, grant.languages, transaction);
		await lockAssignedRole(grant.roleId, transaction);
		const current = await Membership.query({ client: transaction })
			.where('id', membership.id)
			.forUpdate()
			.firstOrFail();

		return this.saveGrant(current, grant, transaction);
	}

	async updateFromInput(membership: Membership, project: Project | null, data: GrantInput, actor: User) {
		try {
			if (data.mode === 'permissions') {
				return await this.updateCustomGrant(membership, project, data, actor);
			}

			const result = await this.grantService.resolve(project, data, actor);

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

	async createOrUpdate(
		user: User,
		project: Project | null,
		grant: ResolvedGrant,
		transaction?: TransactionClientContract,
	): Promise<Membership> {
		if (!transaction) {
			return database.transaction(async (databaseTransaction) =>
				this.createOrUpdate(user, project, grant, databaseTransaction),
			);
		}

		await lockLanguageScope(project?.id ?? null, grant.languages, transaction);
		await lockAssignedRole(grant.roleId, transaction);
		await User.query({ client: transaction }).where('id', user.id).forUpdate().firstOrFail();

		const existing = await this.findFor(user, project, transaction);

		return existing ? this.update(existing, grant, transaction) : this.create(user, project, grant, transaction);
	}

	async remove(membership: Membership) {
		await database.transaction(async (databaseTransaction) => {
			await lockLanguageScope(membership.projectId, [], databaseTransaction);
			membership.useTransaction(databaseTransaction);
			await this.revokeStaleInvitations(membership, databaseTransaction);
			await membership.delete();
		});
	}

	private async updateCustomGrant(membership: Membership, project: Project | null, data: GrantInput, actor: User) {
		return database.transaction(async (client) => {
			await lockLanguageScope(membership.projectId, [], client);

			const current = await Membership.query({ client })
				.where('id', membership.id)
				.forUpdate()
				.preload('permissions')
				.firstOrFail();
			const result = await this.grantService.resolve(project, data, actor, {
				client,
				currentPermissions: current.roleId === null ? current.permissions : [],
			});

			if (result.success) {
				await this.saveGrant(current, result.grant, client);
			}

			return result;
		});
	}

	private async saveGrant(membership: Membership, grant: ResolvedGrant, transaction: TransactionClientContract) {
		membership.roleId = grant.roleId;

		await membership.save();
		await this.syncGrant(membership, grant);
		await this.revokeStaleInvitations(membership, transaction);

		return membership;
	}

	private async revokeStaleInvitations(membership: Membership, transaction: TransactionClientContract) {
		const user = await User.query({ client: transaction }).where('id', membership.userId).firstOrFail();
		const query = Invitation.query({ client: transaction }).where('email', user.email).whereNull('acceptedAt');
		const staleInvitation = membership.projectId
			? query.where('projectId', membership.projectId)
			: query.whereNull('projectId');

		await staleInvitation.delete();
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
