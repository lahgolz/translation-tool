import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model';
import { ModelPermission, Permission } from '@holoyan/adonisjs-permissions';
import type { PermissionInterface } from '@holoyan/adonisjs-permissions/types';

import { DEFAULT_SCOPE, ROLE_MODEL_TYPE } from '../services/role_writes.ts';

export function scopeEligiblePermissions(query: ModelQueryBuilderContract<typeof Permission>) {
	const permissions = Permission.table;

	query
		.where(`${permissions}.allowed`, true)
		.where(`${permissions}.entity_type`, '*')
		.whereNull(`${permissions}.entity_id`)
		.where(`${permissions}.scope`, DEFAULT_SCOPE)
		.whereNotExists((denials) =>
			denials
				.from(`${permissions} as denied`)
				.where('denied.allowed', false)
				.whereColumn('denied.slug', `${permissions}.slug`)
				.whereColumn('denied.scope', `${permissions}.scope`),
		);
}

export function eligiblePermissionQuery(client?: QueryClientContract) {
	const query = Permission.query({ client });

	scopeEligiblePermissions(query);

	return query;
}

export async function permissionOptions(slugs?: string[], client?: QueryClientContract) {
	const query = eligiblePermissionQuery(client).orderBy('slug').orderBy('id');

	if (slugs) {
		query.whereIn('slug', slugs);
	}

	const permissions = await query;
	const bySlug = new Map<string, InstanceType<typeof Permission>>();

	for (const permission of permissions) {
		if (!bySlug.has(permission.slug)) {
			bySlug.set(permission.slug, permission);
		}
	}

	return bySlug.values().toArray();
}

export async function rolePermissionsById(roleIds: number[], client?: QueryClientContract) {
	const byRole = new Map<number, PermissionInterface[]>();

	if (roleIds.length === 0) {
		return byRole;
	}

	const permissions = Permission.table;
	const assignments = ModelPermission.table;
	const rows = await eligiblePermissionQuery(client)
		.join(assignments, `${assignments}.permission_id`, `${permissions}.id`)
		.where(`${assignments}.model_type`, ROLE_MODEL_TYPE)
		.whereIn(`${assignments}.model_id`, roleIds)
		.distinct(`${permissions}.*`, `${assignments}.model_id as assigned_role_id`);

	for (const permission of rows) {
		const roleId = Number(permission.$extras.assigned_role_id);
		const grants = byRole.get(roleId) ?? [];

		grants.push(permission);
		byRole.set(roleId, grants);
	}

	return byRole;
}
