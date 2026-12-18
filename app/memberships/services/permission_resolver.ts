import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { Acl } from '@holoyan/adonisjs-permissions';

import { ADMIN_ROLE, isLanguageScopedRole, LANGUAGE_PERMISSIONS } from '#permissions/lib/catalogue';
import { rolePermissionsById, scopeEligiblePermissions } from '#permissions/queries/permission_query';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import Membership from '../models/membership.ts';

export interface MembershipGrant {
	permissions: Set<string>;
	languages: string[] | null;
}

type EffectiveAccess = 'all' | Map<number | null, MembershipGrant>;
type AccessByScope = Map<number | null | undefined, Promise<EffectiveAccess>>;

export class PermissionAccess {
	constructor(
		private grants: MembershipGrant[] | 'all',
		private isProjectScoped: boolean,
	) {}

	can(permission: string | string[]) {
		if (this.grants === 'all') {
			return true;
		}

		const requested = Array.isArray(permission) ? permission : [permission];

		return this.grants.some(({ permissions }) => requested.some((slug) => permissions.has(slug)));
	}

	canAll(permissions: string[]) {
		return permissions.every((permission) => this.can(permission));
	}

	languagesFor(permission: string) {
		if (this.grants === 'all') {
			return null;
		}

		const granting = this.grants.filter(({ permissions }) => permissions.has(permission));

		if (granting.some(({ languages }) => languages === null)) {
			return null;
		}

		return [...new Set(granting.flatMap(({ languages }) => languages ?? []))];
	}

	delegableLanguages(slugs: string[], languages: string[] | null) {
		let eligible = languages;

		for (const slug of slugs) {
			if (!this.can(slug)) {
				return 'denied';
			}

			if (!this.isProjectScoped || !LANGUAGE_PERMISSIONS.has(slug)) {
				continue;
			}

			const scope = this.languagesFor(slug);

			if (scope === null) {
				continue;
			}

			if (eligible === null) {
				return 'denied';
			}

			eligible = eligible.filter((code) => scope.includes(code));
		}

		return eligible;
	}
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
		const access = await this.forScope(user, project);

		return access.can(permission);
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
		const access = await this.forScope(user, project);

		return access.languagesFor(permission);
	}

	async forScope(user: User, project?: Project | null, client?: QueryClientContract) {
		const projectId = project?.id ?? null;
		const access = client ? await this.load(user, client, projectId) : await this.access(user, projectId);

		if (access === 'all') {
			return new PermissionAccess(access, projectId !== null);
		}

		const global = access.get(null);
		const local = project ? access.get(project.id) : undefined;

		return new PermissionAccess([...(global ? [global] : []), ...(local ? [local] : [])], projectId !== null);
	}

	async accessibleProjectIds(user: User, permissions: string[]): Promise<number[] | 'all'> {
		const access = await this.access(user);

		if (access === 'all') {
			return 'all';
		}

		const global = access.get(null);

		if (global && new PermissionAccess([global], false).can(permissions)) {
			return 'all';
		}

		return [...access].flatMap(([id, grant]) =>
			id !== null && new PermissionAccess([grant], true).can(permissions) ? [id] : [],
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
			.preload('permissions', scopeEligiblePermissions)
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
}

export default PermissionResolver;
