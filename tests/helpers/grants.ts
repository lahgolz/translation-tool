import app from '@adonisjs/core/services/app';
import { Acl } from '@holoyan/adonisjs-permissions';

import { UserFactory } from '#database/factories/user_factory';
import { MembershipService } from '#memberships/services/membership_service';
import { isLanguageScopedRole } from '#permissions/lib/catalogue';
import type Role from '#permissions/models/role';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

const memberships = await app.container.make(MembershipService);

export async function grantMembership(user: User, permissionSlugs: string[], project: Project | null = null) {
	const permissions = await Promise.all(
		permissionSlugs.map(async (slug) => Acl.permission().create({ slug, title: slug })),
	);
	const permissionIds = permissions.map((permission) => Number(permission.id));

	return memberships.create({ user, project, grant: { roleId: null, permissionIds, languages: [] } });
}

export async function grantRole({
	user,
	role,
	project = null,
	languages = [],
}: {
	user: User;
	role: Pick<Role, 'id' | 'slug'>;
	project?: Project | null;
	languages?: string[];
}) {
	const requiresLanguages = project !== null && isLanguageScopedRole(role.slug);
	const hasLanguages = languages.length > 0;

	if (requiresLanguages !== hasLanguages) {
		throw new Error('Language assignments require a language-scoped project role.');
	}

	return memberships.create({ user, project, grant: { roleId: Number(role.id), permissionIds: [], languages } });
}

export async function createUserWithGrants(permissionSlugs: string[], project: Project | null = null) {
	const user = await UserFactory.create();

	await grantMembership(user, permissionSlugs, project);

	return user;
}
