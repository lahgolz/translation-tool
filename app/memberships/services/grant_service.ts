import { inject } from '@adonisjs/core';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { Acl, Permission } from '@holoyan/adonisjs-permissions';
import type { PermissionInterface } from '@holoyan/adonisjs-permissions/types';

import { ADMIN_ROLE, isLanguageScopedRole, LANGUAGE_PERMISSIONS } from '#permissions/lib/catalogue';
import Role from '#permissions/models/role';
import { RoleService, type RoleWithPermissions } from '#permissions/services/role_service';
import PermissionTransformer from '#permissions/transformers/permission_transformer';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import AssignableRoleTransformer from '../transformers/assignable_role_transformer.ts';
import { languagesForPermission, PermissionResolver, permissionSlugsOf } from './permission_resolver.ts';

export interface GrantInput {
	mode: 'role' | 'permissions';
	roleId?: number;
	permissions?: string[];
	languages?: string[];
}

export interface ResolvedGrant {
	roleId: number | null;
	permissionIds: number[];
	languages: string[];
}

export type GrantResult = { success: true; grant: ResolvedGrant } | { success: false; error: string };
type Ceiling = { slugs: Set<string> | 'all'; languageBounds: Map<string, string[] | null> };

const OUTSIDE_CEILING = 'You cannot grant permissions you do not have';
const OUTSIDE_LANGUAGES = 'You cannot grant access to languages outside your own assignments';

function delegableLanguages(ceiling: Ceiling, slugs: string[], languages: string[] | null) {
	if (ceiling.slugs === 'all') {
		return languages;
	}

	let eligible = languages;

	for (const slug of slugs) {
		if (!ceiling.slugs.has(slug)) {
			return 'denied';
		}

		const scope = ceiling.languageBounds.get(slug);

		if (!scope) {
			continue;
		}

		if (eligible === null) {
			return 'denied';
		}

		eligible = eligible.filter((code) => scope.includes(code));
	}

	return eligible;
}

@inject()
export class GrantService {
	constructor(
		private roleService: RoleService,
		private permissionResolver: PermissionResolver,
	) {}

	async resolve({
		project,
		input,
		actor,
		options,
	}: {
		project: Project | null;
		input: GrantInput;
		actor: User;
		options?: { currentPermissions: PermissionInterface[]; client: QueryClientContract };
	}): Promise<GrantResult> {
		const ceiling = await this.ceiling(actor, project, options?.client);

		if (input.mode === 'role') {
			return this.resolveRole(project, input, ceiling);
		}

		const requested = [...new Set(input.permissions)];
		const permissions = await Permission.query({ client: options?.client }).whereIn('slug', requested);
		const retained = (options?.currentPermissions ?? []).filter(
			({ slug }) => delegableLanguages(ceiling, [slug], null) === 'denied',
		);

		if (permissions.length === 0 && (requested.length > 0 || retained.length === 0)) {
			return { success: false, error: 'Select at least one permission' };
		}

		if (
			delegableLanguages(
				ceiling,
				permissions.map(({ slug }) => slug),
				null,
			) === 'denied'
		) {
			return { success: false, error: OUTSIDE_CEILING };
		}

		return {
			success: true,
			grant: {
				roleId: null,
				permissionIds: [...permissions, ...retained].map(({ id }) => Number(id)),
				languages: [],
			},
		};
	}

	async grantOptions(actor: User, project: Project | null, roleInventory?: RoleWithPermissions[]) {
		const [roles, permissions, ceiling, active] = await Promise.all([
			roleInventory ?? this.roleService.listAssignableRolesWithPermissions(),
			Permission.query().orderBy('slug', 'asc'),
			this.ceiling(actor, project),
			this.activeCodes(project),
		]);
		const allowedRoles = roles
			.map(({ role, permissions: rolePermissions }) => {
				const choices = project && isLanguageScopedRole(role.slug) ? active : null;
				const allowedLanguages = delegableLanguages(
					ceiling,
					rolePermissions.map(({ slug }) => slug),
					choices,
				);

				return allowedLanguages === 'denied' || allowedLanguages?.length === 0 ? null : { role, allowedLanguages };
			})
			.filter((role) => role !== null);
		const allowedPermissions = permissions.filter(({ slug }) => delegableLanguages(ceiling, [slug], null) !== 'denied');

		return {
			roleOptions: AssignableRoleTransformer.transform(allowedRoles),
			permissionOptions: PermissionTransformer.transform(allowedPermissions),
		};
	}

	private async resolveRole(project: Project | null, input: GrantInput, ceiling: Ceiling): Promise<GrantResult> {
		const role = input.roleId ? await Role.findBy('id', input.roleId) : null;

		if (!role || role.slug === ADMIN_ROLE.slug) {
			return { success: false, error: 'Select a valid role' };
		}

		const permissions = await Acl.role(role).permissions();
		const isScoped = project !== null && isLanguageScopedRole(role.slug);
		const languages = isScoped ? [...new Set(input.languages)] : [];

		if (isScoped && languages.length === 0) {
			return { success: false, error: `Select at least one language for the ${role.title ?? role.slug} role` };
		}

		if (isScoped) {
			const active = await this.activeCodes(project);

			if (languages.some((code) => !active.includes(code))) {
				return { success: false, error: 'Languages must be active languages of this project' };
			}
		}

		const allowed = delegableLanguages(
			ceiling,
			permissions.map(({ slug }) => slug),
			isScoped ? languages : null,
		);

		if (allowed === 'denied') {
			return { success: false, error: OUTSIDE_CEILING };
		}

		if (allowed && allowed.length !== languages.length) {
			return { success: false, error: OUTSIDE_LANGUAGES };
		}

		return { success: true, grant: { roleId: Number(role.id), permissionIds: [], languages } };
	}

	private async ceiling(actor: User, project: Project | null, client?: QueryClientContract): Promise<Ceiling> {
		const grants = await this.permissionResolver.grantsFor(actor, project, client);
		const slugs = grants === 'all' ? grants : permissionSlugsOf(grants);
		const languageBounds = new Map<string, string[] | null>();

		if (project && grants !== 'all') {
			for (const permission of LANGUAGE_PERMISSIONS) {
				languageBounds.set(permission, languagesForPermission(grants, permission));
			}
		}

		return { slugs, languageBounds };
	}

	private async activeCodes(project: Project | null) {
		if (!project) {
			return [];
		}

		const languages = Object.hasOwn(project.$preloaded, 'languages')
			? project.languages
			: await project.related('languages').query();

		return languages.map(({ languageCode }) => languageCode);
	}
}

export default GrantService;
