import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { ModelPermission, Permission } from '@holoyan/adonisjs-permissions';
import type { PermissionInterface } from '@holoyan/adonisjs-permissions/types';

import Role from '../models/role.ts';
import { DEFAULT_SCOPE, ROLE_MODEL_TYPE } from '../services/role_writes.ts';

export async function rolePermissionsById(roleIds: number[], client?: QueryClientContract) {
	const byRole = new Map<number, PermissionInterface[]>();

	if (roleIds.length === 0) {
		return byRole;
	}

	const permissions = Permission.table;
	const assignments = ModelPermission.table;
	const rows = await Permission.query({ client })
		.join(assignments, `${assignments}.permission_id`, `${permissions}.id`)
		.where(`${assignments}.model_type`, ROLE_MODEL_TYPE)
		.whereIn(`${assignments}.model_id`, roleIds)
		.where(`${permissions}.scope`, DEFAULT_SCOPE)
		.whereNotExists((query) =>
			query
				.from(`${permissions} as denied`)
				.where('denied.allowed', false)
				.whereColumn('denied.slug', `${permissions}.slug`)
				.whereColumn('denied.scope', `${permissions}.scope`),
		)
		.distinct(`${permissions}.*`, `${assignments}.model_id as assigned_role_id`);

	for (const permission of rows) {
		const roleId = Number(permission.$extras.assigned_role_id);
		const grants = byRole.get(roleId) ?? [];

		grants.push(permission);
		byRole.set(roleId, grants);
	}

	return byRole;
}

export class RoleQuery {
	listPermissions() {
		return Permission.query().orderBy('slug', 'asc');
	}

	async findBySlug(slug: string) {
		return Role.findByOrFail('slug', slug);
	}
}

export default RoleQuery;
