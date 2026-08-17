import type { HttpContext } from '@adonisjs/core/http';

import Project from '#projects/models/project';

import Membership from '../models/membership.ts';
import grantService from '../services/grant_service.ts';
import membershipService from '../services/membership_service.ts';
import { updateMembershipValidator } from '../validators/memberships.ts';

export default class MembershipsController {
	async update({ params, request, auth, response, session }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const membership = await this.findInScope(params.id, project);
		const data = await request.validateUsing(updateMembershipValidator);

		const user = auth.getUserOrFail();
		const result = await grantService.resolve(project, data, user);

		if (!result.success) {
			session.flash('error', result.error);

			return response.redirect().back();
		}

		await membershipService.update(membership, result.grant);

		session.flash('success', 'Membership updated');

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const membership = await this.findInScope(params.id, project);

		await membershipService.remove(membership);

		session.flash('success', 'Membership removed');

		return response.redirect().back();
	}

	private async resolveProject(slug?: string) {
		return slug ? Project.findByOrFail('slug', slug) : null;
	}

	private async findInScope(id: string, project: Project | null) {
		const query = Membership.query().where('id', id);

		return (project ? query.where('projectId', project.id) : query.whereNull('projectId')).firstOrFail();
	}
}
