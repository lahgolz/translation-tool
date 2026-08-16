import type Project from '#projects/models/project';
import { Permission } from '@holoyan/adonisjs-permissions';

import Role from '#permissions/models/role';

import { LANGUAGE_SCOPED_ROLES } from './permission_resolver.ts';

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

export class GrantService {
	async resolve(project: Project | null, input: GrantInput): Promise<GrantResult> {
		return input.mode === 'role' ? this.resolveRole(project, input) : this.resolvePermissions(input);
	}

	private async resolveRole(project: Project | null, input: GrantInput): Promise<GrantResult> {
		const role = input.roleId ? await Role.find(input.roleId) : null;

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
		const slugs = [...new Set(input.permissions ?? [])];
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

export default new GrantService();
