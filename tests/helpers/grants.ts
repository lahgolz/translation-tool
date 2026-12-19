import app from '@adonisjs/core/services/app';
import { Acl } from '@holoyan/adonisjs-permissions';

import { UserFactory } from '#database/factories/user_factory';
import { MembershipService } from '#memberships/services/membership_service';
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
	role: Pick<Role, 'id'>;
	project?: Project | null;
	languages?: string[];
}) {
	return memberships.create({ user, project, grant: { roleId: Number(role.id), permissionIds: [], languages } });
}

export async function createUserWithGrants(permissionSlugs: string[], project: Project | null = null) {
	const user = await UserFactory.create();

	await grantMembership(user, permissionSlugs, project);

	return user;
}
