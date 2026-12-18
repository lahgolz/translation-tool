import { inject } from '@adonisjs/core';

import { MembershipPanelService } from '#memberships/services/membership_panel_service';
import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import type User from '#users/models/user';

import type Project from '../models/project.ts';
import { PROJECT_SETTINGS, ProjectPolicy } from '../policies/project_policy.ts';
import { ProjectQuery } from '../queries/project_query.ts';

@inject()
export class ProjectPageService {
	// oxlint-disable-next-line max-params
	constructor(
		private membershipPanelService: MembershipPanelService,
		private permissionResolver: PermissionResolver,
		private projectPolicy: ProjectPolicy,
		private projectQuery: ProjectQuery,
	) {}

	async index(user: User) {
		const [accessibleProjectIds, canCreate] = await Promise.all([
			this.permissionResolver.accessibleProjectIds(user, [PERMISSION.ViewProject, ...PROJECT_SETTINGS]),
			this.projectPolicy.canCreate(user),
		]);
		const candidates = await this.projectQuery.listForIds(accessibleProjectIds);
		const entries = await Promise.all(
			candidates.map(async (project) => ({
				project,
				access: await this.projectPolicy.access(user, project),
			})),
		);
		const visible = entries.filter(({ access }) => access.canView || access.canOpenSettings);

		return {
			projects: visible.map(({ project }) => project),
			projectNavigation: Object.fromEntries(
				visible.map(({ project, access }) => [
					project.id,
					{ canView: access.canView, canOpenSettings: access.canOpenSettings },
				]),
			),
			canCreate,
		};
	}

	async settings(project: Project, actor: User) {
		const access = await this.projectPolicy.access(actor, project);
		const panel = await this.membershipPanelService.read(actor, project);

		return { ...access, ...panel };
	}
}

export default ProjectPageService;
