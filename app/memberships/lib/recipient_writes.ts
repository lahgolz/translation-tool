import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';

import Invitation from '../models/invitation.ts';

export async function lockMembershipRecipient(email: string, transaction: TransactionClientContract) {
	if (transaction.dialect.name === 'postgres') {
		const key = `memberships:${email.trim().toLowerCase()}`;

		await transaction.rawQuery('select pg_advisory_xact_lock(hashtextextended(?, 0))', [key]);

		return;
	}

	await transaction
		.from('invitations')
		.whereRaw('1 = 0')
		.update({ email: transaction.raw('email') });
}

export async function withMembershipRecipient<T>(
	email: string,
	write: (transaction: TransactionClientContract) => Promise<T>,
) {
	return database.transaction(async (transaction) => {
		await lockMembershipRecipient(email, transaction);

		return write(transaction);
	});
}

export function unacceptedInvitations(email: string, projectId: number | null, transaction: TransactionClientContract) {
	const query = Invitation.query({ client: transaction }).where('email', email).whereNull('acceptedAt');

	return projectId === null ? query.whereNull('projectId') : query.where('projectId', projectId);
}
