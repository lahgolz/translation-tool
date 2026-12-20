import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Role from '#permissions/models/role';
import { lockRoleCatalogue, syncRolePermissions } from '#permissions/services/role_writes';
import { compete, holdMembershipRecipient, waitForBlocked } from '#test-helpers/concurrency';
import { createUserWithGrants, grantMembership, grantRole } from '#test-helpers/grants';
import { builtInRole, createRole } from '#test-helpers/roles';

import { withMembershipRecipients } from '../../lib/recipient_writes.ts';
import Invitation from '../../models/invitation.ts';
import Membership from '../../models/membership.ts';
import { InvitationService } from '../../services/invitation_service.ts';
import { MembershipService } from '../../services/membership_service.ts';

const memberships = await app.container.make(MembershipService);
const invitations = await app.container.make(InvitationService);

test.group('Concurrent membership grant writes', () => {
	test('denies role edits, custom edits and invitations waiting on a revoked global manager', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const actor = await createUserWithGrants(['members.manage', 'project.view']);
		const role = await builtInRole('viewer');
		const replacement = await createRole('replacement', 'Replacement');

		await Acl.role(replacement).sync(['project.view']);

		const roleMember = await grantRole({ user: await UserFactory.create(), role, project });
		const customMember = await grantMembership(await UserFactory.create(), ['key.rename'], project);
		const previousInvite = await invitations.create({
			email: 'waiting@example.test',
			project,
			grant: { roleId: Number(role.id), permissionIds: [], languages: [] },
			invitedBy: actor,
		});
		const actorMembership = await Membership.findByOrFail('userId', actor.id);
		const operations = async () =>
			Promise.allSettled([
				memberships.updateFromInput({
					membership: roleMember,
					data: { mode: 'role', roleId: Number(replacement.id) },
					actor,
				}),
				memberships.updateFromInput({
					membership: customMember,
					data: { mode: 'permissions', permissions: ['project.view'] },
					actor,
				}),
				invitations.invite(
					project,
					{
						email: previousInvite.email,
						delivery: 'link',
						mode: 'role',
						roleId: Number(replacement.id),
					},
					actor,
				),
			]);
		let waiting: ReturnType<typeof operations> | undefined;

		try {
			await withMembershipRecipients([actor.email], async (transaction) => {
				waiting = operations();

				await waitForBlocked(transaction, 3);

				const current = await Membership.findOrFail(actorMembership.id, { client: transaction });

				await current.load('permissions');

				const retained = current.permissions.filter(({ slug }) => slug !== 'members.manage');

				await current.related('permissions').sync(retained.map(({ id }) => Number(id)));
			});
		} finally {
			await waiting;
		}

		assert.deepEqual(
			await waiting,
			Array.from({ length: 3 }, () => ({
				status: 'fulfilled',
				value: { success: false, error: "You don't have permission to manage members." },
			})),
		);

		await roleMember.refresh();
		await customMember.load('permissions');

		assert.equal(roleMember.roleId, Number(role.id));
		assert.deepEqual(
			customMember.permissions.map(({ slug }) => slug),
			['key.rename'],
		);

		const pending = await Invitation.query().where('email', previousInvite.email);

		assert.deepEqual(
			pending.map(({ id }) => id),
			[previousInvite.id],
		);
	}).skip(database.connection().dialect.name !== 'postgres', 'Requires independent PostgreSQL advisory locks');

	test('serializes reciprocal manager edits with the same recipient lock order', async ({ assert }) => {
		const first = await createUserWithGrants(['members.manage', 'project.view']);
		const second = await createUserWithGrants(['members.manage', 'project.view']);
		const firstMembership = await Membership.findByOrFail('userId', first.id);
		const secondMembership = await Membership.findByOrFail('userId', second.id);
		const replacement = await builtInRole('viewer');
		const data = { mode: 'role' as const, roleId: Number(replacement.id) };
		const results = await compete(holdMembershipRecipient(first.email), () => [
			memberships.updateFromInput({ membership: firstMembership, data, actor: second }),
			memberships.updateFromInput({ membership: secondMembership, data, actor: first }),
		]);

		assert.lengthOf(
			results.filter(({ success }) => success),
			1,
		);
		assert.deepInclude(results, { success: false, error: "You don't have permission to manage members." });
	});

	test('evaluates the current contents of a role after a catalogue write commits', async ({ assert }) => {
		const actor = await createUserWithGrants(['members.manage', 'project.view']);
		const original = await builtInRole('viewer');
		const replacement = await createRole('replacement', 'Replacement');
		const extra = await Acl.permission().create({ slug: 'translation.export', title: 'Export' });

		await Acl.role(replacement).sync(['project.view']);

		const membership = await grantRole({ user: await UserFactory.create(), role: original });
		const transaction = await database.transaction();
		let waiting: Promise<Awaited<ReturnType<MembershipService['updateFromInput']>>> | undefined;

		try {
			await lockRoleCatalogue(transaction);

			waiting = memberships.updateFromInput({
				membership,
				data: { mode: 'role', roleId: Number(replacement.id) },
				actor,
			});

			void Promise.allSettled([waiting]);
			await waitForBlocked(transaction);

			const current = await Role.findOrFail(replacement.id, { client: transaction });

			await syncRolePermissions(current, [Number(extra.id)], transaction);
			await transaction.commit();
		} finally {
			if (!transaction.isCompleted) {
				await transaction.rollback();
			}

			await waiting;
		}

		assert.deepEqual(await waiting, { success: false, error: 'You cannot grant permissions you do not have' });

		await membership.refresh();

		assert.equal(membership.roleId, Number(original.id));
	}).skip(database.connection().dialect.name !== 'postgres', 'Requires independent PostgreSQL catalogue locks');
});
