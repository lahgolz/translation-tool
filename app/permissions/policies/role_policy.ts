import type Role from '../models/role.ts';

export class RolePolicy {
	canDelete(role: Role) {
		return !role.isSystem;
	}
}

export default RolePolicy;
