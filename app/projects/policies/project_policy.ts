import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import type User from '#users/models/user';

import type Project from '../models/project.ts';

export const PROJECT_SETTINGS = [PERMISSION.ManageProject, PERMISSION.ManageMembers];
export type ProjectDestination = 'projects.show' | 'projects.settings';

@inject()
export class ProjectPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async canCreate(user: User) {
		return this.permissionResolver.can(user, PERMISSION.ManageProject);
	}

	async access(user: User, project: Project) {
		const permissions = await this.permissionResolver.forScope(user, project);
		const canView = permissions.can(PERMISSION.ViewProject);
		const canManageProject = permissions.can(PERMISSION.ManageProject);
		const canManageMembers = permissions.can(PERMISSION.ManageMembers);

		const canOpenSettings = canManageProject || canManageMembers;
		let destination: ProjectDestination | null = null;

		if (canView) {
			destination = 'projects.show';
		} else if (canOpenSettings) {
			destination = 'projects.settings';
		}

		return { canView, canManageProject, canManageMembers, canOpenSettings, destination };
	}

	async destination(user: User, project: Project) {
		const access = await this.access(user, project);

		return access.destination;
	}

	async canExport(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.ExportTranslations, project);
	}

	async canImport(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.ImportTranslations, project);
	}
}

export default ProjectPolicy;
