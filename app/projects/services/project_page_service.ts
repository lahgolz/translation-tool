import { inject } from '@adonisjs/core';

import { GrantService } from '#memberships/services/grant_service';
import { InvitationService } from '#memberships/services/invitation_service';
import { MembershipService } from '#memberships/services/membership_service';
import { PermissionResolver } from '#memberships/services/permission_resolver';
import type User from '#users/models/user';

import type Project from '../models/project.ts';
import { PROJECT_SETTINGS, PROJECT_VIEW, ProjectPolicy } from '../policies/project_policy.ts';
import { ProjectQuery } from '../queries/project_query.ts';

@inject()
export class ProjectPageService {
	constructor(
		private grantService: GrantService,
		private invitationService: InvitationService,
		private membershipService: MembershipService,
		private permissionResolver: PermissionResolver,
		private projectPolicy: ProjectPolicy,
		private projectQuery: ProjectQuery,
	) {}

	async index(user: User) {
		const [accessibleProjectIds, canCreate] = await Promise.all([
			this.permissionResolver.accessibleProjectIds(user, [PROJECT_VIEW, ...PROJECT_SETTINGS]),
			this.projectPolicy.canCreate(user),
		]);
		const candidates = await this.projectQuery.listForIds(accessibleProjectIds);
		const entries = await Promise.all(
			candidates.map(async (project) => ({ project, access: await this.projectPolicy.access(user, project) })),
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
		const { canManageMembers } = access;

		if (!canManageMembers) {
			return {
				...access,
				memberships: [],
				globalMemberships: [],
				invitations: [],
				roleOptions: [],
				permissionOptions: [],
			};
		}

		const [memberships, globalMemberships, invitations, options] = await Promise.all([
			this.membershipService.listFor(project),
			this.membershipService.listFor(null),
			this.invitationService.listFor(project),
			this.grantService.grantOptions(actor, project),
		]);

		return {
			...access,
			memberships,
			globalMemberships,
			invitations,
			...options,
		};
	}
}

export default ProjectPageService;
