import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { Acl } from '@holoyan/adonisjs-permissions';

import { ADMIN_ROLE, isLanguageScopedRole } from '#permissions/lib/catalogue';
import { rolePermissionsById } from '#permissions/queries/role_query';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import Membership from '../models/membership.ts';

export interface MembershipGrant {
	permissions: Set<string>;
	languages: string[] | null;
}

type EffectiveAccess = 'all' | Map<number | null, MembershipGrant>;
type AccessByScope = Map<number | null | undefined, Promise<EffectiveAccess>>;

export function permissionSlugsOf(grants: MembershipGrant[]) {
	return new Set(grants.flatMap(({ permissions }) => [...permissions]));
}

export function languagesForPermission(grants: MembershipGrant[], permission: string) {
	const granting = grants.filter(({ permissions }) => permissions.has(permission));

	if (granting.some(({ languages }) => languages === null)) {
		return null;
	}

	return [...new Set(granting.flatMap(({ languages }) => languages ?? []))];
}

export class PermissionResolver {
	static forRequest() {
		const resolver = new PermissionResolver();
		resolver.requestAccess = new Map();

		return resolver;
	}

	private requestAccess?: Map<number, AccessByScope>;

	refresh(user: User) {
		this.requestAccess?.delete(user.id);
	}

	async can(user: User, permission: string | string[], project?: Project | null) {
		const slugs = await this.permissionSlugs(user, project);

		return slugs === 'all' || this.hasAny(slugs, permission);
	}

	async canInAnyScope(user: User, permission: string | string[]) {
		const access = await this.access(user);

		return access === 'all' || access.values().some(({ permissions }) => this.hasAny(permissions, permission));
	}

	async permissionSlugs(
		user: User,
		project?: Project | null,
		client?: QueryClientContract,
	): Promise<Set<string> | 'all'> {
		const grants = await this.grantsFor(user, project, client);

		return grants === 'all' ? grants : permissionSlugsOf(grants);
	}

	async canForLanguage({
		user,
		permission,
		project,
		languageCode,
	}: {
		user: User;
		permission: string;
		project: Project;
		languageCode: string;
	}) {
		const languages = await this.languagesFor(user, permission, project);

		return languages === null || languages.includes(languageCode);
	}

	async languagesFor(user: User, permission: string, project?: Project | null) {
		const grants = await this.grantsFor(user, project);

		return grants === 'all' ? null : languagesForPermission(grants, permission);
	}

	async grantsFor(user: User, project?: Project | null, client?: QueryClientContract) {
		const projectId = project?.id ?? null;
		const access = client ? await this.load(user, client, projectId) : await this.access(user, projectId);

		if (access === 'all') {
			return access;
		}

		const global = access.get(null);
		const local = project ? access.get(project.id) : undefined;

		return [...(global ? [global] : []), ...(local ? [local] : [])];
	}

	async accessibleProjectIds(user: User, permissions: string[]): Promise<number[] | 'all'> {
		const access = await this.access(user);

		if (access === 'all' || this.hasAny(access.get(null)?.permissions ?? new Set(), permissions)) {
			return 'all';
		}

		return [...access].flatMap(([id, grant]) =>
			id !== null && this.hasAny(grant.permissions, permissions) ? [id] : [],
		);
	}

	protected async load(user: User, client?: QueryClientContract, projectId?: number | null): Promise<EffectiveAccess> {
		const hasAdminRole = await Acl.model(user).withQueryOptions({ client }).hasRole(ADMIN_ROLE.slug);

		if (hasAdminRole) {
			return 'all';
		}

		const query = Membership.query({ client })
			.where('userId', user.id)
			.preload('role')
			.preload('permissions')
			.preload('languages');

		if (projectId === null) {
			query.whereNull('projectId');
		} else if (projectId !== undefined) {
			query.where((scope) => scope.whereNull('projectId').orWhere('projectId', projectId));
		}

		const memberships = await query;
		const roleIds = new Set(memberships.flatMap(({ role }) => (role ? [Number(role.id)] : [])));
		const rolePermissions = await rolePermissionsById([...roleIds], client);

		return new Map(
			memberships.map(({ projectId: scope, role, permissions, languages }) => [
				scope,
				{
					permissions: new Set(
						(role ? (rolePermissions.get(Number(role.id)) ?? []) : permissions).map(({ slug }) => slug),
					),
					languages:
						scope !== null && role && isLanguageScopedRole(role.slug)
							? languages.map(({ languageCode }) => languageCode)
							: null,
				},
			]),
		);
	}

	private async access(user: User, projectId?: number | null) {
		if (!this.requestAccess) {
			return this.load(user, undefined, projectId);
		}

		const scopes: AccessByScope = this.requestAccess.get(user.id) ?? new Map();
		const cached = scopes.get(undefined) ?? scopes.get(projectId);

		if (cached) {
			return cached;
		}

		const access = this.load(user, undefined, projectId);

		scopes.set(projectId, access);

		if (typeof projectId === 'number' && !scopes.has(null)) {
			scopes.set(null, access);
		}

		this.requestAccess.set(user.id, scopes);

		return access;
	}

	private hasAny(slugs: Set<string>, permission: string | string[]) {
		return Array.isArray(permission) ? permission.some((slug) => slugs.has(slug)) : slugs.has(permission);
	}
}

export default PermissionResolver;
