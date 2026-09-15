import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type Membership from '../models/membership.ts';
import type { GrantInput } from '../services/grant_service.ts';
import GrantService from '../services/grant_service.ts';
import MembershipService from '../services/membership_service.ts';

@inject()
export class UpdateMembershipAction {
	constructor(
		private grantService: GrantService,
		private membershipService: MembershipService,
	) {}

	async handle(membership: Membership, project: Project | null, data: GrantInput, actor: User) {
		const result = await this.grantService.resolve(project, data, actor);

		if (!result.success) {
			return result;
		}

		await this.membershipService.update(membership, result.grant);

		return result;
	}
}

export default UpdateMembershipAction;
