import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type { GrantInput } from '../services/grant_service.ts';
import GrantService from '../services/grant_service.ts';
import InvitationService from '../services/invitation_service.ts';
import MembershipService from '../services/membership_service.ts';

export type InviteMemberInput = GrantInput & {
	email: string;
	delivery: 'email' | 'link';
};

@inject()
export class InviteMemberAction {
	constructor(
		private grantService: GrantService,
		private invitationService: InvitationService,
		private membershipService: MembershipService,
	) {}

	async handle(project: Project | null, data: InviteMemberInput, actor: User) {
		const invitedUser = await this.invitationService.findUserByEmail(data.email);
		const hasAccess = invitedUser ? await this.membershipService.hasAccess(invitedUser, project) : false;

		if (hasAccess) {
			return {
				success: false as const,
				error: project
					? 'This person is already a member of this project'
					: 'This person is already a member of all projects',
			};
		}

		const result = await this.grantService.resolve(project, data, actor);

		if (!result.success) {
			return result;
		}

		const invitation = await this.invitationService.create({
			email: data.email,
			project,
			grant: result.grant,
			invitedBy: actor,
		});

		if (data.delivery === 'email') {
			await this.invitationService.sendEmail(invitation);
		}

		return { success: true as const, invitation, delivery: data.delivery };
	}
}

export default InviteMemberAction;
