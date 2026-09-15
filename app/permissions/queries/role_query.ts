import { Permission } from '@holoyan/adonisjs-permissions';

import Role from '../models/role.ts';

export class RoleQuery {
	listPermissions() {
		return Permission.query().orderBy('slug', 'asc');
	}

	async findBySlug(slug: string) {
		return Role.findByOrFail('slug', slug);
	}
}

export default RoleQuery;
