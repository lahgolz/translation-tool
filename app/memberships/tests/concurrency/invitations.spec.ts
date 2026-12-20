import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import DomainEvent from '#common/models/domain_event';
import { UserFactory } from '#database/factories/user_factory';
import { compete, holdMembershipRecipient } from '#test-helpers/concurrency';
import { builtInRole } from '#test-helpers/roles';
import User from '#users/models/user';

import Invitation from '../../models/invitation.ts';
import Membership from '../../models/membership.ts';
import { InvitationService } from '../../services/invitation_service.ts';

const invitationService = await app.container.make(InvitationService);

test.group('Concurrent invitation transitions', () => {
	test('serializes competing global invitations and preserves the grant that wins acceptance', async ({ assert }) => {
		const viewerRole = await builtInRole('viewer');
		const developerRole = await builtInRole('developer');
		const user = await User.create({ email: 'competing-invitee@example.com', password: 'secret123' });
		const invitedBy = await UserFactory.create();
		const issued = await compete(holdMembershipRecipient(user.email), () =>
			[viewerRole, developerRole].map(async (role) =>
				invitationService.create({
					email: user.email,
					project: null,
					grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
					invitedBy,
				}),
			),
		);
		const pending = await Invitation.query().where('email', user.email).whereNull('acceptedAt');

		assert.lengthOf(pending, 1);

		const [current] = pending;
		const [first, second] = issued;
		const displaced = first.token === current.token ? second : first;

		assert.isNull(await Invitation.findBy('id', displaced.id));

		const sibling = await Invitation.create({
			email: user.email,
			roleId: displaced.roleId,
			token: 'legacy-sibling',
			expiresAt: current.expiresAt,
			invitedByUserId: invitedBy.id,
		});
		const results = await compete(holdMembershipRecipient(user.email), () => [
			invitationService.accept(current.token, user),
			invitationService.accept(sibling.token, user),
		]);

		const accepted = results.filter((result) => result.success);

		assert.lengthOf(accepted, 1);
		assert.deepInclude(results, { success: false, failure: 'already_member' });

		const membership = await Membership.query().where('userId', user.id).whereNull('projectId').firstOrFail();

		assert.equal(membership.roleId, accepted[0].invitation.roleId);
	});

	test('consumes one registration invitation once when two requests compete', async ({ assert }) => {
		const role = await builtInRole('viewer');
		const invitation = await invitationService.create({
			email: 'competing-registration@example.test',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: await UserFactory.create(),
		});
		const registration = { name: 'New Member', password: 'secret123' };
		const results = await compete(holdMembershipRecipient(invitation.email), () => [
			invitationService.accept(invitation.token, registration),
			invitationService.accept(invitation.token, registration),
		]);

		assert.lengthOf(
			results.filter(({ success }) => success),
			1,
		);
		assert.deepInclude(results, { success: false, failure: 'accepted' });

		const accounts = await User.query().where('email', invitation.email);

		assert.lengthOf(accounts, 1);
		assert.lengthOf(await Membership.query().where('userId', accounts[0].id), 1);

		const events = await DomainEvent.query().where('eventType', 'membership.accepted');

		assert.lengthOf(events, 1);
		assert.equal(events[0].actorId, accounts[0].id);
	});

	test('serializes invitation revocation against registration and grant transfer', async ({ assert }) => {
		const role = await builtInRole('viewer');
		const inviter = await UserFactory.create();
		const invitation = await invitationService.create({
			email: 'competing-revocation@example.test',
			project: null,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: inviter,
		});
		const [accepted, revoked] = await compete(holdMembershipRecipient(invitation.email), () => [
			invitationService.accept(invitation.token, { name: 'New Member', password: 'secret123' }),
			invitationService.remove(invitation, inviter),
		]);

		assert.equal(accepted.success, !revoked);

		const events = await DomainEvent.query().whereIn('eventType', [
			'membership.accepted',
			'membership.invitation_revoked',
		]);

		assert.lengthOf(events, 1);
		assert.equal(events[0].eventType, accepted.success ? 'membership.accepted' : 'membership.invitation_revoked');

		if (accepted.success) {
			assert.isNotNull(accepted.invitation.acceptedAt);
			assert.equal(accepted.membership.roleId, Number(role.id));
		} else {
			assert.equal(accepted.failure, 'not_found');
			assert.isNull(await User.findBy('email', invitation.email));
			assert.isNull(await Invitation.findBy('id', invitation.id));
		}
	});
});
