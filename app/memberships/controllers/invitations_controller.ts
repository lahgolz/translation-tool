import type { HttpContext } from '@adonisjs/core/http';

import Project from '#projects/models/project';

import Invitation from '../models/invitation.ts';
import grantService from '../services/grant_service.ts';
import invitationService from '../services/invitation_service.ts';
import membershipService from '../services/membership_service.ts';
import { inviteMemberValidator } from '../validators/memberships.ts';

export default class InvitationsController {
	async store({ params, request, auth, response, session }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const data = await request.validateUsing(inviteMemberValidator);

		const invitedUser = await invitationService.findUserByEmail(data.email);

		if (invitedUser && (await membershipService.hasAccess(invitedUser, project))) {
			session.flash(
				'error',
				project ? 'This person is already a member of this project' : 'This person is already a member of all projects',
			);

			return response.redirect().back();
		}

		const user = auth.getUserOrFail();
		const result = await grantService.resolve(project, data, user);

		if (!result.success) {
			session.flash('error', result.error);

			return response.redirect().back();
		}

		const invitation = await invitationService.create({
			email: data.email,
			project,
			grant: result.grant,
			invitedBy: user,
		});

		if (data.delivery === 'email') {
			await invitationService.sendEmail(invitation);

			session.flash('success', 'Invitation email sent');
		} else {
			session.flash('success', 'Invitation created. Copy the link to share it.');
		}

		return response.redirect().back();
	}

	async resend({ params, response, session }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const invitation = await this.findInScope(params.id, project);

		await invitationService.sendEmail(invitation);

		session.flash('success', 'Invitation email sent');

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const invitation = await this.findInScope(params.id, project);

		await invitationService.remove(invitation);

		session.flash('success', 'Invitation removed');

		return response.redirect().back();
	}

	private async resolveProject(slug?: string) {
		return slug ? Project.findByOrFail('slug', slug) : null;
	}

	private async findInScope(id: string, project: Project | null) {
		const query = Invitation.query().where('id', id);

		return (project ? query.where('projectId', project.id) : query.whereNull('projectId')).firstOrFail();
	}
}
