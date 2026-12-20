import { Acl } from '@holoyan/adonisjs-permissions';

import { type ADMIN_ROLE, type DEFAULT_ROLES, SYSTEM_ROLE_SLUGS } from '#permissions/lib/catalogue';
import Role from '#permissions/models/role';
import { reconcilePermissionCatalogue } from '#permissions/services/reconcile_permission_catalogue';

type BuiltInSlug = (typeof DEFAULT_ROLES)[number]['slug'] | typeof ADMIN_ROLE.slug;

export async function builtInRole(slug: BuiltInSlug) {
	const role = await Role.query().where('slug', slug).where('scope', 'default').first();

	if (role?.isSystem) {
		return role;
	}

	await reconcilePermissionCatalogue();

	return Role.query().where('slug', slug).where('scope', 'default').firstOrFail();
}

export async function createRole(slug: string, title: string) {
	if (SYSTEM_ROLE_SLUGS.includes(slug)) {
		throw new Error('Use builtInRole for system role fixtures.');
	}

	return Acl.role().create({ slug, title });
}
