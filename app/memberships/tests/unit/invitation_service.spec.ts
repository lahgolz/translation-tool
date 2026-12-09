import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';

import User from '#users/models/user';

import Invitation from '../../models/invitation.ts';
import { InvitationService } from '../../services/invitation_service.ts';

const invitationService = await app.container.make(InvitationService);

function makeInvitation(overrides: Partial<Invitation> = {}) {
	const invitation = new Invitation();
	invitation.email = 'invitee@example.com';
	invitation.acceptedAt = null;
	invitation.expiresAt = DateTime.now().plus({ days: 1 });

	Object.assign(invitation, overrides);

	return invitation;
}

function user(email: string) {
	const account = new User();
	account.email = email;

	return account;
}

test.group('InvitationService.statusOf', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('reports a missing invitation', ({ assert }) => {
		assert.equal(invitationService.statusOf(null), 'not_found');
	});

	test('prioritizes accepted over expired', ({ assert }) => {
		const invitation = makeInvitation({
			acceptedAt: DateTime.now().minus({ minutes: 1 }),
			expiresAt: DateTime.now().minus({ days: 1 }),
		});

		assert.equal(invitationService.statusOf(invitation), 'accepted');
	});

	test('reports expired invitations', ({ assert }) => {
		const invitation = makeInvitation({ expiresAt: DateTime.now().minus({ seconds: 1 }) });

		assert.equal(invitationService.statusOf(invitation), 'expired');
	});

	test('rejects a logged-in user with a different email', ({ assert }) => {
		const invitation = makeInvitation();

		assert.equal(invitationService.statusOf(invitation, user('other@example.com')), 'wrong_account');
	});

	test('accepts a pending invitation for the matching account', ({ assert }) => {
		const invitation = makeInvitation();

		assert.isNull(invitationService.statusOf(invitation, user(invitation.email)));
	});

	test('does not require an account to inspect a pending invitation', ({ assert }) => {
		const invitation = makeInvitation();

		assert.isNull(invitationService.statusOf(invitation));
	});
});
