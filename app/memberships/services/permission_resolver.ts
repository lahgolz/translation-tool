import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model';
import { Acl } from '@holoyan/adonisjs-permissions';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import Membership from '../models/membership.ts';

type MembershipQuery = ModelQueryBuilderContract<typeof Membership, Membership>;

export const LANGUAGE_SCOPED_ROLES = ['translator', 'reviewer'];

export interface MembershipGrant {
	permissions: Set<string>;
	languages: string[] | null;
}

export class PermissionResolver {
	async isAdmin(user: User) {
		return user.hasRole('admin');
	}

	async grantsFor(user: User, project?: Project | null) {
		const query = Membership.query().where('userId', user.id);

		if (project) {
			query.where((scoped) => scoped.whereNull('projectId').orWhere('projectId', project.id));
		} else {
			query.whereNull('projectId');
		}

		return this.toGrants(await this.withGrantData(query));
	}

	async can(user: User, permission: string | string[], project?: Project | null) {
		const isAdmin = await this.isAdmin(user);

		if (isAdmin) {
			return true;
		}

		const grants = await this.grantsFor(user, project);

		return this.anyGrants(grants, permission);
	}

	async canInAnyScope(user: User, permission: string | string[]) {
		const isAdmin = await this.isAdmin(user);

		if (isAdmin) {
			return true;
		}

		const grants = await this.toGrants(await this.withGrantData(Membership.query().where('userId', user.id)));

		return this.anyGrants(grants, permission);
	}

	async permissionSlugs(user: User, project?: Project | null): Promise<Set<string> | 'all'> {
		const isAdmin = await this.isAdmin(user);

		if (isAdmin) {
			return 'all';
		}

		const grants = await this.grantsFor(user, project);
		const slugs = new Set<string>();

		for (const grant of grants) {
			for (const slug of grant.permissions) {
				slugs.add(slug);
			}
		}

		return slugs;
	}

	async canForLanguage(user: User, permission: string, project: Project, languageCode: string) {
		const isAdmin = await this.isAdmin(user);

		if (isAdmin) {
			return true;
		}

		const grants = await this.grantsFor(user, project);

		return grants.some(
			(grant) =>
				grant.permissions.has(permission) && (grant.languages === null || grant.languages.includes(languageCode)),
		);
	}

	async languagesFor(user: User, permission: string, project: Project) {
		const isAdmin = await this.isAdmin(user);

		if (isAdmin) {
			return null;
		}

		const grants = await this.grantsFor(user, project);
		const granting = grants.filter((grant) => grant.permissions.has(permission));

		if (granting.some((grant) => grant.languages === null)) {
			return null;
		}

		return [...new Set(granting.flatMap((grant) => grant.languages ?? []))];
	}

	async accessibleProjectIds(user: User): Promise<number[] | 'all'> {
		const isAdmin = await this.isAdmin(user);

		if (isAdmin) {
			return 'all';
		}

		const memberships = await this.withGrantData(Membership.query().where('userId', user.id));
		const projectIds: number[] = [];

		for (const membership of memberships) {
			const grant = await this.toGrant(membership);

			if (!grant.permissions.has('project.view')) {
				continue;
			}

			if (membership.projectId === null) {
				return 'all';
			}

			projectIds.push(membership.projectId);
		}

		return projectIds;
	}

	private anyGrants(grants: MembershipGrant[], permission: string | string[]) {
		const permissions = Array.isArray(permission) ? permission : [permission];

		return grants.some((grant) => permissions.some((slug) => grant.permissions.has(slug)));
	}

	private withGrantData(query: MembershipQuery) {
		return query.preload('role').preload('permissions').preload('languages');
	}

	private async toGrants(memberships: Membership[]) {
		return Promise.all(memberships.map(async (membership) => this.toGrant(membership)));
	}

	private async toGrant(membership: Membership): Promise<MembershipGrant> {
		const permissions = membership.role
			? (await Acl.role(membership.role).permissions()).map((permission) => permission.slug)
			: membership.permissions.map((permission) => permission.slug);

		return {
			permissions: new Set(permissions),
			languages: this.languageScopeOf(membership),
		};
	}

	private languageScopeOf(membership: Membership) {
		if (membership.isGlobal || !membership.role?.slug || !LANGUAGE_SCOPED_ROLES.includes(membership.role.slug)) {
			return null;
		}

		return membership.languages.map((language) => language.languageCode);
	}
}

export default new PermissionResolver();
