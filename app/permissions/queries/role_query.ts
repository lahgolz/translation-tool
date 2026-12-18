import Role from '../models/role.ts';

export class RoleQuery {
	async findBySlug(slug: string) {
		return Role.findByOrFail('slug', slug);
	}
}

export default RoleQuery;
