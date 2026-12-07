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
		const { projects, manageableProjectIds } = await this.projectPageService.index(user);

		return inertia.render('projects/index', {
			projects: ProjectTransformer.transform(projects),
			manageableProjectIds,
		});
	}

	async create({ inertia }: HttpContext) {
		return inertia.modal('projects/create', {}, { route: 'projects.index' });
	}

	async store({ request, response, session }: HttpContext) {
		const data = await request.validateUsing(createProjectValidator);
		const project = await this.projectService.createProject(data);

		session.flash('success', 'Project created');

		return response.redirect().toRoute('projects.show', { slug: project.slug });
	}

	async show({ params, request, auth, breadcrumbs, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);

		breadcrumbs.add(project.name, request.url());

		return inertia.render('projects/show', {
			project: ProjectTransformer.transform(project),
			breadcrumbs: breadcrumbs.get(),
			canManageProject: await this.projectPolicy.canManage(user, project),
			canExport: await this.projectPolicy.canExport(user, project),
			canImport: await this.projectPolicy.canImport(user, project),
		});
	}

	async update({ params, request, response, session }: HttpContext) {
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const data = await request.validateUsing(updateProjectValidator);

		await this.projectService.updateSettings(project, data);

		session.flash('success', 'Project settings updated');

		return response.redirect().toRoute('projects.show', { slug: project.slug });
	}

	async settings({ params, auth, breadcrumbs, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const page = await this.projectPageService.settings(project, user);

		breadcrumbs.add(project.name, `/projects/${project.slug}`);
		breadcrumbs.add('Settings', `/projects/${project.slug}/settings`);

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
