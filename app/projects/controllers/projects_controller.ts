import type { HttpContext } from '@adonisjs/core/http';

import grantService from '#memberships/services/grant_service';
import invitationService from '#memberships/services/invitation_service';
import membershipService from '#memberships/services/membership_service';
import permissionResolver from '#memberships/services/permission_resolver';
import InvitationTransformer from '#memberships/transformers/invitation_transformer';
import MembershipTransformer from '#memberships/transformers/membership_transformer';
import type User from '#users/models/user';

import Project from '../models/project.ts';
import projectService from '../services/project_service.ts';
import ProjectTransformer from '../transformers/project_transformer.ts';
import { createProjectValidator, updateProjectValidator } from '../validators/projects.ts';

export default class ProjectsController {
	async index({ auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const accessibleProjectIds = await permissionResolver.accessibleProjectIds(user);
		const query = Project.query().preload('languages').orderBy('name', 'asc');

		if (accessibleProjectIds !== 'all') {
			query.whereIn('id', accessibleProjectIds);
		}

		const projects = await query;
		const manageableProjectIds = (
			await Promise.all(
				projects.map(async (project) => ({
					id: project.id,
					canManage: await permissionResolver.can(user, 'project.manage', project),
				})),
			)
		)
			.filter((project) => project.canManage)
			.map((project) => project.id);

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
		const project = await projectService.createProject(data);

		session.flash('success', 'Project created');

		return response.redirect().toRoute('projects.show', { slug: project.slug });
	}

	async show({ params, request, auth, breadcrumbs, inertia }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).preload('languages').firstOrFail();
		const user = auth.getUserOrFail();

		breadcrumbs.add(project.name, request.url());

		return inertia.render('projects/show', {
			project: ProjectTransformer.transform(project),
			breadcrumbs: breadcrumbs.get(),
			canManageProject: await permissionResolver.can(user, 'project.manage', project),
		});
	}

	async update({ params, request, response, session }: HttpContext) {
		const project = await Project.findByOrFail('slug', params.slug);
		const data = await request.validateUsing(updateProjectValidator);

		await projectService.updateSettings(project, data);

		session.flash('success', 'Project settings updated');

		return response.redirect().toRoute('projects.show', { slug: project.slug });
	}

	async settings({ params, auth, breadcrumbs, inertia }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).preload('languages').firstOrFail();
		const user = auth.getUserOrFail();

		breadcrumbs.add(project.name, `/projects/${project.slug}`);
		breadcrumbs.add('Settings', `/projects/${project.slug}/settings`);

		const [canManageProject, canManageMembers] = await Promise.all([
			permissionResolver.can(user, 'project.manage', project),
			permissionResolver.can(user, 'members.manage', project),
		]);

		const membershipProps = canManageMembers
			? await this.membershipProps(project, user)
			: {
					memberships: [],
					globalMemberships: [],
					invitations: [],
					roleOptions: [],
					permissionOptions: [],
				};

		return inertia.render('projects/settings', {
			project: ProjectTransformer.transform(project),
			breadcrumbs: breadcrumbs.get(),
			canManageProject,
			canManageMembers,
			...membershipProps,
		});
	}

	private async membershipProps(project: Project, actor: User) {
		const [projectMemberships, globalMemberships, invitations, options] = await Promise.all([
			membershipService.listFor(project),
			membershipService.listFor(null),
			invitationService.listFor(project),
			grantService.grantOptions(actor, project),
		]);

		return {
			memberships: MembershipTransformer.transform(projectMemberships),
			globalMemberships: MembershipTransformer.transform(globalMemberships),
			invitations: InvitationTransformer.transform(invitations),
			...options,
		};
	}
}
