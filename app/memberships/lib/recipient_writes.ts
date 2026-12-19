import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';

import { lockRoleCatalogueForRead } from '#permissions/services/role_writes';
import { lockProject } from '#projects/lib/project_language_scope';
import { normalizeAccountEmail } from '#users/lib/account_email';

import Invitation from '../models/invitation.ts';

async function lockMembershipRecipient(email: string, transaction: TransactionClientContract) {
	if (transaction.dialect.name === 'postgres') {
		const key = `memberships:${email}`;

		await transaction.rawQuery('select pg_advisory_xact_lock(hashtextextended(?, 0))', [key]);

		return;
	}

	await transaction
		.from('invitations')
		.whereRaw('1 = 0')
		.update({ email: transaction.raw('email') });
}

export async function withMembershipRecipients<T>(
	emails: string[],
	write: (transaction: TransactionClientContract) => Promise<T>,
) {
	return database.transaction(async (transaction) => {
		const recipients = [...new Set(emails.map((email) => normalizeAccountEmail(email)))].toSorted((left, right) => {
			if (left === right) {
				return 0;
			}

			return left < right ? -1 : 1;
		});

		for (const email of recipients) {
			await lockMembershipRecipient(email, transaction);
		}

		return write(transaction);
	});
}

export function unacceptedInvitations(email: string, projectId: number | null, transaction: TransactionClientContract) {
	const query = Invitation.query({ client: transaction })
		.where('email', normalizeAccountEmail(email))
		.whereNull('acceptedAt');

	return projectId === null ? query.whereNull('projectId') : query.where('projectId', projectId);
}

export async function lockGrantScope(projectId: number | null, transaction: TransactionClientContract) {
	const project = projectId === null ? null : await lockProject(projectId, transaction);

	await lockRoleCatalogueForRead(transaction);

	return project;
}
