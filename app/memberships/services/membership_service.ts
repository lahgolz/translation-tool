import type Project from '#projects/models/project';
import db from '@adonisjs/lucid/services/db';
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database';

import User from '#users/models/user';

import Membership from '../models/membership.ts';
import type { ResolvedGrant } from './grant_service.ts';

export class MembershipService {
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

	async hasAccess(user: User, project: Project | null) {
		if (await this.findFor(user, null)) {
			return true;
		}

		return project ? Boolean(await this.findFor(user, project)) : false;
	}

	async create(
		user: User,
		project: Project | null,
		grant: ResolvedGrant,
		transaction?: TransactionClientContract,
	): Promise<Membership> {
		if (!transaction) {
			return db.transaction(async (trx) => this.create(user, project, grant, trx));
		}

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
			return db.transaction(async (trx) => this.update(membership, grant, trx));
		}

		membership.useTransaction(transaction);
		membership.roleId = grant.roleId;

		await membership.save();
		await this.syncGrant(membership, grant);

		return membership;
	}

	async createOrUpdate(
		user: User,
		project: Project | null,
		grant: ResolvedGrant,
		transaction?: TransactionClientContract,
	): Promise<Membership> {
		if (!transaction) {
			return db.transaction(async (trx) => this.createOrUpdate(user, project, grant, trx));
		}

		await User.query({ client: transaction }).where('id', user.id).forUpdate().firstOrFail();

		const existing = await this.findFor(user, project, transaction);

		return existing ? this.update(existing, grant, transaction) : this.create(user, project, grant, transaction);
	}

	async remove(membership: Membership) {
		await membership.delete();
	}

	private async syncGrant(membership: Membership, grant: ResolvedGrant) {
		await membership.related('permissions').sync(grant.permissionIds);
		await membership.related('languages').query().delete();

		if (grant.languages.length > 0) {
			await membership.related('languages').createMany(grant.languages.map((languageCode) => ({ languageCode })));
		}
	}
}

export default new MembershipService();
