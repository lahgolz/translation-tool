import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import type User from '#users/models/user';

import type Project from '../models/project.ts';

export const PROJECT_SETTINGS = [PERMISSION.ManageProject, PERMISSION.ManageMembers];

@inject()
export class ProjectPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async canCreate(user: User) {
		return this.permissionResolver.can(user, PERMISSION.ManageProject);
	}

	async access(user: User, project: Project) {
		const permissions = await this.permissionResolver.permissionSlugs(user, project);
		const canView = permissions === 'all' || permissions.has(PERMISSION.ViewProject);
		const canManageProject = permissions === 'all' || permissions.has(PERMISSION.ManageProject);
		const canManageMembers = permissions === 'all' || permissions.has(PERMISSION.ManageMembers);

		return { canView, canManageProject, canManageMembers, canOpenSettings: canManageProject || canManageMembers };
	}

	async destination(user: User, project: Project) {
		const { canView, canOpenSettings } = await this.access(user, project);

		if (canView) {
			return 'projects.show';
		}

		return canOpenSettings ? 'projects.settings' : null;
	}

	async canExport(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.ExportTranslations, project);
	}

	async canImport(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.ImportTranslations, project);
	}
}

export default ProjectPolicy;
