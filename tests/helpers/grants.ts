import { Acl } from '@holoyan/adonisjs-permissions';

import { UserFactory } from '#database/factories/user_factory';
import Membership from '#memberships/models/membership';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

export async function grantMembership(user: User, permissionSlugs: string[], project: Project | null = null) {
	const membership = await Membership.create({ userId: user.id, projectId: project?.id ?? null });
	const permissions = await Promise.all(
		permissionSlugs.map(async (slug) => Acl.permission().create({ slug, title: slug })),
	);
	const permissionIds = permissions.map((permission) => Number(permission.id));

	await membership.related('permissions').sync(permissionIds);

	return membership;
}

export async function createUserWithGrants(permissionSlugs: string[], project: Project | null = null) {
	const user = await UserFactory.create();

	await grantMembership(user, permissionSlugs, project);

	return user;
}
