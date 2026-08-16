import { Permission } from '@holoyan/adonisjs-permissions';

import roleService from '#permissions/services/role_service';
import PermissionTransformer from '#permissions/transformers/permission_transformer';

import AssignableRoleTransformer from '../transformers/assignable_role_transformer.ts';

export async function grantOptions() {
	const [roles, permissions] = await Promise.all([
		roleService.listAssignableRoles(),
		Permission.query().orderBy('slug', 'asc'),
	]);

	return {
		roleOptions: AssignableRoleTransformer.transform(roles),
		permissionOptions: PermissionTransformer.transform(permissions),
	};
}
