import { inject } from '@adonisjs/core';
import { Acl, Permission } from '@holoyan/adonisjs-permissions';

import Role from '#permissions/models/role';
import { RoleService } from '#permissions/services/role_service';
import PermissionTransformer from '#permissions/transformers/permission_transformer';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import AssignableRoleTransformer from '../transformers/assignable_role_transformer.ts';
import { PermissionResolver, LANGUAGE_SCOPED_ROLES } from './permission_resolver.ts';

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

@inject()
export class GrantService {
	constructor(
		private roleService: RoleService,
		private permissionResolver: PermissionResolver,
	) {}

	async resolve(project: Project | null, input: GrantInput, actor: User): Promise<GrantResult> {
		const result =
			input.mode === 'role' ? await this.resolveRole(project, input) : await this.resolvePermissions(input);

		if (!result.success) {
			return result;
		}

		return this.enforceCeiling(actor, project, result.grant);
	}

	async grantOptions(actor: User, project: Project | null) {
		const [roles, permissions, ceiling] = await Promise.all([
			this.roleService.listAssignableRoles(),
			Permission.query().orderBy('slug', 'asc'),
			this.permissionResolver.permissionSlugs(actor, project),
		]);

		const allowedRoles = [];

		for (const role of roles) {
			const rolePermissions = await Acl.role(role).permissions();
			const rolePermissionSlugs = rolePermissions.map((permission) => permission.slug);

			if (this.withinCeiling(ceiling, rolePermissionSlugs)) {
				allowedRoles.push(role);
			}
		}

		const allowedPermissions = permissions.filter((permission) => this.withinCeiling(ceiling, [permission.slug]));

		return {
			roleOptions: AssignableRoleTransformer.transform(allowedRoles),
			permissionOptions: PermissionTransformer.transform(allowedPermissions),
		};
	}

	private async enforceCeiling(actor: User, project: Project | null, grant: ResolvedGrant): Promise<GrantResult> {
		const ceiling = await this.permissionResolver.permissionSlugs(actor, project);
		const granted = await this.permissionSlugsOf(grant);

		if (!this.withinCeiling(ceiling, [...granted])) {
			return { success: false, error: 'You cannot grant permissions you do not have' };
		}

		return { success: true, grant };
	}

	private withinCeiling(ceiling: Set<string> | 'all', slugs: string[]) {
		return ceiling === 'all' || slugs.every((slug) => ceiling.has(slug));
	}

	private async permissionSlugsOf(grant: ResolvedGrant): Promise<Set<string>> {
		if (grant.roleId) {
			const role = await Role.findBy('id', grant.roleId);
			const permissions = role ? await Acl.role(role).permissions() : [];

			return new Set(permissions.map((permission) => permission.slug));
		}

		const permissions = await Permission.query().whereIn('id', grant.permissionIds);

		return new Set(permissions.map((permission) => permission.slug));
	}

	private async resolveRole(project: Project | null, input: GrantInput): Promise<GrantResult> {
		const role = input.roleId ? await Role.findBy('id', input.roleId) : null;

		if (!role || role.slug === 'admin') {
			return { success: false, error: 'Select a valid role' };
		}

		const languages = await this.resolveLanguages(project, role, input.languages ?? []);

		if (languages.error) {
			return { success: false, error: languages.error };
		}

		return { success: true, grant: { roleId: Number(role.id), permissionIds: [], languages: languages.languages } };
	}

	private async resolvePermissions(input: GrantInput): Promise<GrantResult> {
		const slugs = [...new Set(input.permissions)];
		const permissions = await Permission.query().whereIn('slug', slugs);

		if (permissions.length === 0) {
			return { success: false, error: 'Select at least one permission' };
		}

		return {
			success: true,
			grant: {
				roleId: null,
				permissionIds: permissions.map((permission) => Number(permission.id)),
				languages: [],
			},
		};
	}

	private async resolveLanguages(
		project: Project | null,
		role: Role,
		requested: string[],
	): Promise<{ languages: string[]; error?: string }> {
		if (!project || !role.slug || !LANGUAGE_SCOPED_ROLES.includes(role.slug)) {
			return { languages: [] };
		}

		const languages = [...new Set(requested)];

		if (languages.length === 0) {
			return { languages: [], error: `Select at least one language for the ${role.title ?? role.slug} role` };
		}

		const active = await project.related('languages').query();
		const activeCodes = new Set(active.map((language) => language.languageCode));

		if (languages.some((code) => !activeCodes.has(code))) {
			return { languages: [], error: 'Languages must be active languages of this project' };
		}

		return { languages };
	}
}

export default GrantService;
