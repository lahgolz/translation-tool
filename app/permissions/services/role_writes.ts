import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { ModelPermission } from '@holoyan/adonisjs-permissions';

import Role from '../models/role.ts';

export const DEFAULT_SCOPE = 'default';
export const ROLE_MODEL_TYPE = 'roles';

export class RoleUnavailable extends Error {
	constructor() {
		super('This role is no longer available. Choose another role.');
	}
}

export async function lockAssignedRole(roleId: number | null, transaction: TransactionClientContract) {
	if (roleId === null) {
		return;
	}

	const role = await Role.query({ client: transaction }).select('id').where('id', roleId).forUpdate().first();

	if (!role) {
		throw new RoleUnavailable();
	}
}

export async function lockRoleCatalogue(transaction: TransactionClientContract) {
	if (transaction.dialect.name === 'postgres') {
		await transaction.rawQuery('LOCK TABLE roles IN SHARE ROW EXCLUSIVE MODE');

		return;
	}

	await transaction
		.from('roles')
		.whereRaw('1 = 0')
		.update({ slug: transaction.raw('slug') });
}

export async function syncRolePermissions(role: Role, permissionIds: number[], transaction: TransactionClientContract) {
	await ModelPermission.query({ client: transaction })
		.where('modelType', ROLE_MODEL_TYPE)
		.where('modelId', role.id)
		.delete();

	if (permissionIds.length > 0) {
		await ModelPermission.createMany(
			permissionIds.map((permissionId) => ({ modelType: ROLE_MODEL_TYPE, modelId: role.id, permissionId })),
			{ client: transaction },
		);
	}
}
