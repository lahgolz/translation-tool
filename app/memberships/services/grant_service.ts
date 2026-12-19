import { inject } from '@adonisjs/core';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import type { PermissionInterface } from '@holoyan/adonisjs-permissions/types';

import { ADMIN_ROLE, isLanguageScopedRole, PERMISSION } from '#permissions/lib/catalogue';
import Role from '#permissions/models/role';
import { eligiblePermissionQuery, permissionOptions, rolePermissionsById } from '#permissions/queries/permission_query';
import { RoleService, type RoleWithPermissions } from '#permissions/services/role_service';
import { RoleUnavailable } from '#permissions/services/role_writes';
import PermissionTransformer from '#permissions/transformers/permission_transformer';
import { InactiveProjectLanguages, hasActiveLanguages } from '#projects/lib/project_language_scope';
import type Project from '#projects/models/project';
import ProjectLanguage from '#projects/models/project_language';
import type User from '#users/models/user';

import type Invitation from '../models/invitation.ts';
import AssignableRoleTransformer from '../transformers/assignable_role_transformer.ts';
import { type PermissionAccess, PermissionResolver } from './permission_resolver.ts';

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

export class InvalidGrant extends Error {}

type InvitationGrantResult =
	| { success: true; grant: ResolvedGrant }
	| { success: false; failure: 'grant_unavailable' | 'languages_unavailable' };

const OUTSIDE_CEILING = 'You cannot grant permissions you do not have';
const OUTSIDE_LANGUAGES = 'You cannot grant access to languages outside your own assignments';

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
		write,
	}: {
		project: Project | null;
		input: GrantInput;
		actor: User;
		write?: { currentPermissions?: PermissionInterface[]; client: QueryClientContract };
	}): Promise<GrantResult> {
		const ceiling = await this.permissionResolver.forScope(actor, project, write?.client);

		if (write && !ceiling.can(PERMISSION.ManageMembers)) {
			return { success: false, error: "You don't have permission to manage members." };
		}

		if (input.mode === 'role') {
			return this.resolveRole({ project, input, ceiling, client: write?.client });
		}

		const requested = [...new Set(input.permissions)];
		const permissions = await permissionOptions(requested, write?.client);
		const currentIds = write?.currentPermissions?.map(({ id }) => Number(id)) ?? [];
		const current = currentIds.length > 0 ? await eligiblePermissionQuery(write?.client).whereIn('id', currentIds) : [];
		const retained = current.filter(({ slug }) => ceiling.delegableLanguages([slug], null) === 'denied');

		if (permissions.length === 0 && (requested.length > 0 || retained.length === 0)) {
			return { success: false, error: 'Select at least one permission' };
		}

		if (
			ceiling.delegableLanguages(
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
				permissionIds: [...new Set([...permissions, ...retained].map(({ id }) => Number(id)))],
				languages: [],
			},
		};
	}

	async validateStoredGrant({
		grant,
		projectId,
		client,
		allowUnavailablePermissions = false,
	}: {
		grant: ResolvedGrant;
		projectId: number | null;
		client?: QueryClientContract;
		allowUnavailablePermissions?: boolean;
	}): Promise<ResolvedGrant> {
		const languages = [...new Set(grant.languages)];
		const permissionIds = [...new Set(grant.permissionIds)];

		if (grant.roleId === null) {
			if (languages.length > 0) {
				throw new InvalidGrant('Language assignments require a language-scoped project role.');
			}

			const permissions = await eligiblePermissionQuery(client).whereIn('id', permissionIds);

			if (permissions.length === 0 || (!allowUnavailablePermissions && permissions.length !== permissionIds.length)) {
				throw new InvalidGrant('Select at least one valid permission');
			}

			return { roleId: null, permissionIds: permissions.map(({ id }) => Number(id)), languages };
		}

		if (permissionIds.length > 0) {
			throw new InvalidGrant('Select either a role or custom permissions');
		}

		const role = await Role.findBy('id', grant.roleId, { client });

		if (!role || role.slug === ADMIN_ROLE.slug) {
			throw new RoleUnavailable();
		}

		await this.validateRoleLanguages({ role, projectId, languages, client });

		return { roleId: Number(role.id), permissionIds: [], languages };
	}

	async invitationGrant(invitation: Invitation, client?: QueryClientContract): Promise<InvitationGrantResult> {
		try {
			const grant = await this.validateStoredGrant({
				projectId: invitation.projectId,
				grant: {
					roleId: invitation.roleId === null ? null : Number(invitation.roleId),
					permissionIds: invitation.permissions.map(({ id }) => Number(id)),
					languages: invitation.languages.map(({ languageCode }) => languageCode),
				},
				client,
				allowUnavailablePermissions: true,
			});

			return { success: true, grant };
		} catch (error) {
			if (error instanceof InactiveProjectLanguages) {
				return { success: false, failure: 'languages_unavailable' };
			}

			if (error instanceof RoleUnavailable || error instanceof InvalidGrant) {
				return { success: false, failure: 'grant_unavailable' };
			}

			throw error;
		}
	}

	async grantOptions(actor: User, project: Project | null, roleInventory?: RoleWithPermissions[]) {
		const [roles, permissions, ceiling, active] = await Promise.all([
			roleInventory ?? this.roleService.listAssignableRolesWithPermissions(),
			permissionOptions(),
			this.permissionResolver.forScope(actor, project),
			this.activeCodes(project),
		]);
		const allowedRoles = roles
			.map(({ role, permissions: rolePermissions }) => {
				const choices = project && isLanguageScopedRole(role.slug) ? active : null;
				const allowedLanguages = ceiling.delegableLanguages(
					rolePermissions.map(({ slug }) => slug),
					choices,
				);

				return allowedLanguages === 'denied' || allowedLanguages?.length === 0 ? null : { role, allowedLanguages };
			})
			.filter((role) => role !== null);
		const allowedPermissions = permissions.filter(({ slug }) => ceiling.delegableLanguages([slug], null) !== 'denied');

		return {
			roleOptions: AssignableRoleTransformer.transform(allowedRoles),
			permissionOptions: PermissionTransformer.transform(allowedPermissions),
		};
	}

	private async resolveRole({
		project,
		input,
		ceiling,
		client,
	}: {
		project: Project | null;
		input: GrantInput;
		ceiling: PermissionAccess;
		client?: QueryClientContract;
	}): Promise<GrantResult> {
		const role = input.roleId ? await Role.findBy('id', input.roleId, { client }) : null;

		if (!role || role.slug === ADMIN_ROLE.slug) {
			return { success: false, error: 'Select a valid role' };
		}

		const roleId = Number(role.id);
		const rolePermissions = await rolePermissionsById([roleId], client);
		const permissions = rolePermissions.get(roleId) ?? [];
		const isScoped = project !== null && isLanguageScopedRole(role.slug);
		const languages = isScoped ? [...new Set(input.languages)] : [];

		try {
			await this.validateRoleLanguages({ role, projectId: project?.id ?? null, languages, client });
		} catch (error) {
			if (error instanceof InvalidGrant || error instanceof InactiveProjectLanguages) {
				return { success: false, error: error.message };
			}

			throw error;
		}

		const allowed = ceiling.delegableLanguages(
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

	private async validateRoleLanguages({
		role,
		projectId,
		languages,
		client,
	}: {
		role: Role;
		projectId: number | null;
		languages: string[];
		client?: QueryClientContract;
	}) {
		if (projectId === null || !isLanguageScopedRole(role.slug)) {
			if (languages.length > 0) {
				throw new InvalidGrant('Language assignments require a language-scoped project role.');
			}

			return;
		}

		if (languages.length === 0) {
			throw new InvalidGrant(`Select at least one language for the ${role.title ?? role.slug} role`);
		}

		if (!(await hasActiveLanguages(projectId, languages, client))) {
			throw new InactiveProjectLanguages();
		}
	}

	private async activeCodes(project: Project | null, client?: QueryClientContract) {
		if (!project) {
			return [];
		}

		const languages =
			!client && Object.hasOwn(project.$preloaded, 'languages')
				? project.languages
				: await ProjectLanguage.query({ client }).where('projectId', project.id);

		return languages.map(({ languageCode }) => languageCode);
	}
}

export default GrantService;
