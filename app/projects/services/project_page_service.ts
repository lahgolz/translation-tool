import { inject } from '@adonisjs/core';

import { GrantService } from '#memberships/services/grant_service';
import { InvitationService } from '#memberships/services/invitation_service';
import { MembershipService } from '#memberships/services/membership_service';
import { PermissionResolver } from '#memberships/services/permission_resolver';
import type User from '#users/models/user';

import type Project from '../models/project.ts';
import { ProjectPolicy } from '../policies/project_policy.ts';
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
		const accessibleProjectIds = await this.permissionResolver.accessibleProjectIds(user);
		const projects = await this.projectQuery.listForIds(accessibleProjectIds);
		const projectPermissions = await Promise.all(
			projects.map(async (project) => ({
				id: project.id,
				canManage: await this.projectPolicy.canManage(user, project),
			})),
		);
		const manageableProjectIds = projectPermissions.filter((project) => project.canManage).map((project) => project.id);

		return { projects, manageableProjectIds };
	}

	async settings(project: Project, actor: User) {
		const [canManageProject, canManageMembers] = await Promise.all([
			this.projectPolicy.canManage(actor, project),
			this.projectPolicy.canManageMembers(actor, project),
		]);

		if (!canManageMembers) {
			return {
				canManageProject,
				canManageMembers,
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
			canManageProject,
			canManageMembers,
			memberships,
			globalMemberships,
			invitations,
			...options,
		};
	}
}

export default ProjectPageService;
