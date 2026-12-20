import type { TransactionClientContract } from '@adonisjs/lucid/types/database';

import Invitation from '../models/invitation.ts';
import Membership from '../models/membership.ts';

export async function languageAssignmentBlocker(
	projectId: number,
	languageCode: string,
	transaction: TransactionClientContract,
) {
	const membership = await Membership.query({ client: transaction })
		.select('id')
		.where('projectId', projectId)
		.whereHas('languages', (languages) => languages.where('languageCode', languageCode))
		.first();

	if (membership) {
		return 'memberships';
	}

	const invitation = await Invitation.query({ client: transaction })
		.select('id')
		.withScopes((scopes) => scopes.pending())
		.where('projectId', projectId)
		.whereHas('languages', (languages) => languages.where('languageCode', languageCode))
		.first();

	return invitation ? 'invitations' : null;
}

export async function roleAssignmentBlocker(roleId: number, transaction: TransactionClientContract) {
	const membership = await Membership.query({ client: transaction }).select('id').where('roleId', roleId).first();

	if (membership) {
		return 'memberships';
	}

	const invitation = await Invitation.query({ client: transaction })
		.select('id')
		.withScopes((scopes) => scopes.pending())
		.where('roleId', roleId)
		.first();

	return invitation ? 'invitations' : null;
}
