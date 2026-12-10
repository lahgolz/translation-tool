import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import InvitationTransformer from '#memberships/transformers/invitation_transformer';
import MembershipTransformer from '#memberships/transformers/membership_transformer';

import { ProjectPolicy } from '../policies/project_policy.ts';
import { ProjectQuery } from '../queries/project_query.ts';
import { ProjectPageService } from '../services/project_page_service.ts';
import { ProjectService } from '../services/project_service.ts';
import ProjectTransformer from '../transformers/project_transformer.ts';
import { createProjectValidator, updateProjectValidator } from '../validators/projects.ts';

@inject()
export default class ProjectsController {
	constructor(
		private projectPolicy: ProjectPolicy,
		private projectQuery: ProjectQuery,
		private projectPageService: ProjectPageService,
		private projectService: ProjectService,
	) {}

	async index({ auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const { projects, projectNavigation, canCreate } = await this.projectPageService.index(user);

		return inertia.render('projects/index', {
			projects: ProjectTransformer.transform(projects),
			projectNavigation,
			canCreate,
		});
	}

	async create({ inertia }: HttpContext) {
		return inertia.modal('projects/create', {}, { route: 'projects.index' });
	}

	async store({ request, response, session, auth }: HttpContext) {
		const data = await request.validateUsing(createProjectValidator);
		const project = await this.projectService.createProject(data);

		session.flash('success', 'Project created');

		const destination = await this.projectPolicy.destination(auth.getUserOrFail(), project);

		return destination
			? response.redirect().toRoute(destination, { projectId: project.id })
			: response.redirect().toRoute('projects.index');
	}

	async show({ params, request, auth, breadcrumbs, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);

		breadcrumbs.add(project.name, request.url());
		const { canOpenSettings } = await this.projectPolicy.access(user, project);

		return inertia.render('projects/show', {
			project: ProjectTransformer.transform(project),
			breadcrumbs: breadcrumbs.get(),
			canOpenSettings,
			canExport: await this.projectPolicy.canExport(user, project),
			canImport: await this.projectPolicy.canImport(user, project),
		});
	}

	async update({ params, request, response, session, auth }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId, false);
		const data = await request.validateUsing(updateProjectValidator);

		await this.projectService.updateSettings(project, data);

		session.flash('success', 'Project settings updated');

		const destination = await this.projectPolicy.destination(auth.getUserOrFail(), project);

		return destination
			? response.redirect().toRoute(destination, { projectId: project.id })
			: response.redirect().toRoute('projects.index');
	}

	async settings({ params, auth, breadcrumbs, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const page = await this.projectPageService.settings(project, user);

		if (page.canView) {
			breadcrumbs.add(project.name, `/projects/${project.id}`);
		}

		breadcrumbs.add('Settings', `/projects/${project.id}/settings`);

		return inertia.render('projects/settings', {
			project: ProjectTransformer.transform(project),
			breadcrumbs: breadcrumbs.get(),
			canManageProject: page.canManageProject,
			canManageMembers: page.canManageMembers,
			memberships: MembershipTransformer.transform(page.memberships),
			globalMemberships: MembershipTransformer.transform(page.globalMemberships),
			invitations: InvitationTransformer.transform(page.invitations),
			roleOptions: page.roleOptions,
			permissionOptions: page.permissionOptions,
		});
	}
}
