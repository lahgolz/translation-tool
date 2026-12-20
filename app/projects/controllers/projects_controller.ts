import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { projectForRequest } from '#permissions/middleware/project_scope';

import { ProjectPolicy } from '../policies/project_policy.ts';
import { ProjectPageService } from '../services/project_page_service.ts';
import { ProjectService } from '../services/project_service.ts';
import ProjectCardTransformer from '../transformers/project_card_transformer.ts';
import ProjectTransformer from '../transformers/project_transformer.ts';
import { createProjectValidator, updateProjectValidator } from '../validators/projects.ts';

@inject()
export default class ProjectsController {
	constructor(
		private projectPolicy: ProjectPolicy,
		private projectPageService: ProjectPageService,
		private projectService: ProjectService,
	) {}

	async index({ auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const { projects, canCreate } = await this.projectPageService.index(user);

		return inertia.render('projects/index', {
			projects: ProjectCardTransformer.transform(projects),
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

	async show(context: HttpContext) {
		const { request, auth, breadcrumbs, inertia } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);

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

	async update(context: HttpContext) {
		const { request, response, session, auth } = context;
		const project = await projectForRequest(context, false);
		const data = await request.validateUsing(updateProjectValidator);

		await this.projectService.updateSettings(project, data);

		session.flash('success', 'Project settings updated');

		const destination = await this.projectPolicy.destination(auth.getUserOrFail(), project);

		return destination
			? response.redirect().toRoute(destination, { projectId: project.id })
			: response.redirect().toRoute('projects.index');
	}

	async settings(context: HttpContext) {
		const { auth, breadcrumbs, inertia } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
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
			memberships: page.memberships,
			globalMemberships: page.globalMemberships,
			invitations: page.invitations,
			roleOptions: page.roleOptions,
			permissionOptions: page.permissionOptions,
		});
	}
}
