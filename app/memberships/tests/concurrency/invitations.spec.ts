import app from '@adonisjs/core/services/app';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { UserFactory } from '#database/factories/user_factory';
import { createViewerRole } from '#test-helpers/roles';
import User from '#users/models/user';

import Invitation from '../../models/invitation.ts';
import Membership from '../../models/membership.ts';
import { InvitationService } from '../../services/invitation_service.ts';

const invitationService = await app.container.make(InvitationService);

test.group('Concurrent invitation transitions', () => {
	test('serializes competing global invitations and preserves the grant that wins acceptance', async ({ assert }) => {
		const viewerRole = await createViewerRole();
		const developerRole = await Acl.role().create({ slug: 'developer', title: 'Developer' });
		const user = await User.create({ email: 'competing-invitee@example.com', password: 'secret123' });
		const invitedBy = await UserFactory.create();
		const issued = await Promise.all(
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
		const results = await Promise.all([
			invitationService.accept(current.token, user),
			invitationService.accept(sibling.token, user),
		]);

		const accepted = results.filter((result) => result.success);

		assert.lengthOf(accepted, 1);
		assert.deepInclude(results, { success: false, failure: 'already_member' });

		const membership = await Membership.query().where('userId', user.id).whereNull('projectId').firstOrFail();

		assert.equal(membership.roleId, accepted[0].invitation.roleId);
	});
});
