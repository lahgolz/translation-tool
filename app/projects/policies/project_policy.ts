import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import type User from '#users/models/user';

import type Project from '../models/project.ts';

export const PROJECT_VIEW = 'project.view';
export const PROJECT_MANAGE = 'project.manage';
export const PROJECT_MEMBERS = 'members.manage';
export const PROJECT_SETTINGS = [PROJECT_MANAGE, PROJECT_MEMBERS];

@inject()
export class ProjectPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async canCreate(user: User) {
		return this.permissionResolver.can(user, PROJECT_MANAGE);
	}

	async access(user: User, project: Project) {
		const permissions = await this.permissionResolver.permissionSlugs(user, project);
		const canView = permissions === 'all' || permissions.has(PROJECT_VIEW);
		const canManageProject = permissions === 'all' || permissions.has(PROJECT_MANAGE);
		const canManageMembers = permissions === 'all' || permissions.has(PROJECT_MEMBERS);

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
		return this.permissionResolver.can(user, 'translation.export', project);
	}

	async canImport(user: User, project: Project) {
		return this.permissionResolver.can(user, 'translation.import', project);
	}
}

export default ProjectPolicy;
