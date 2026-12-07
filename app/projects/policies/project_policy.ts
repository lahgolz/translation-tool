import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import type User from '#users/models/user';

import type Project from '../models/project.ts';

@inject()
export class ProjectPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async canManage(user: User, project: Project) {
		return this.permissionResolver.can(user, 'project.manage', project);
	}

	async canManageMembers(user: User, project: Project) {
		return this.permissionResolver.can(user, 'members.manage', project);
	}

	async canExport(user: User, project: Project) {
		return this.permissionResolver.can(user, 'translation.export', project);
	}

	async canImport(user: User, project: Project) {
		return this.permissionResolver.can(user, 'translation.import', project);
	}
}

export default ProjectPolicy;
