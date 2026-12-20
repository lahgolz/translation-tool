import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import type Project from '#projects/models/project';
import { normalizeAccountEmail } from '#users/lib/account_email';
import type User from '#users/models/user';

import Invitation from '../models/invitation.ts';

export type InvitationFailure =
	| 'not_found'
	| 'expired'
	| 'accepted'
	| 'wrong_account'
	| 'account_exists'
	| 'already_member'
	| 'languages_unavailable'
	| 'grant_unavailable';

export function invitationStatus(invitation: Invitation | null, user?: User | null): InvitationFailure | null {
	if (!invitation) {
		return 'not_found';
	}

	if (invitation.isAccepted) {
		return 'accepted';
	}

	if (invitation.isExpired) {
		return 'expired';
	}

	if (user && normalizeAccountEmail(user.email) !== normalizeAccountEmail(invitation.email)) {
		return 'wrong_account';
	}

	return null;
}

export class InvitationQuery {
	async findByToken(token: string, client?: QueryClientContract) {
		return Invitation.query({ client })
			.where('token', token)
			.preload('project')
			.preload('role')
			.preload('permissions')
			.preload('languages')
			.first();
	}

	async findInScope(id: string, project: Project | null) {
		const query = Invitation.query().where('id', id);

		return (project ? query.where('projectId', project.id) : query.whereNull('projectId')).firstOrFail();
	}
}

export default InvitationQuery;
