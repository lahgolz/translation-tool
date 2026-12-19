import app from '@adonisjs/core/services/app';
import { Acl, Permission } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createUserWithGrants } from '#test-helpers/grants';
import { createRole, createViewerRole } from '#test-helpers/roles';
import User from '#users/models/user';

import Invitation from '../../models/invitation.ts';
import { InvitationService } from '../../services/invitation_service.ts';
import { MembershipService } from '../../services/membership_service.ts';
import { PermissionResolver } from '../../services/permission_resolver.ts';

const memberships = await app.container.make(MembershipService);
const invitations = await app.container.make(InvitationService);

test.group('Grant writes', () => {
	test('rejects invalid direct membership and invitation grants before changing storage', async ({ assert }) => {
		const project = await ProjectFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });

		const user = await UserFactory.create();
		const invitedBy = await UserFactory.create();
		const viewer = await createViewerRole();
		const reviewer = await createRole('reviewer', 'Reviewer');
		const admin = await createRole('admin', 'Admin');
		const permission = await Acl.permission().create({ slug: 'key.rename', title: 'Rename keys' });
		const blocked = await Permission.create({
			slug: 'custom.blocked',
			scope: 'default',
			entityType: '*',
			entityId: null,
			allowed: false,
		});
		const original = await invitations.create({
			email: user.email,
			project,
			grant: { roleId: Number(viewer.id), permissionIds: [], languages: [] },
			invitedBy,
		});
		const cases = [
			{ project, grant: { roleId: null, permissionIds: [], languages: [] }, error: /valid permission/ },
			{
				project,
				grant: { roleId: Number(viewer.id), permissionIds: [Number(permission.id)], languages: [] },
				error: /either a role/,
			},
			{
				project: null,
				grant: { roleId: Number(reviewer.id), permissionIds: [], languages: ['fr'] },
				error: /language-scoped project role/,
			},
			{
				project,
				grant: { roleId: Number(viewer.id), permissionIds: [], languages: ['fr'] },
				error: /language-scoped project role/,
			},
			{
				project,
				grant: { roleId: null, permissionIds: [Number(permission.id)], languages: ['fr'] },
				error: /language-scoped project role/,
			},
			{
				project,
				grant: { roleId: Number(reviewer.id), permissionIds: [], languages: [] },
				error: /at least one language/,
			},
			{
				project,
				grant: { roleId: Number(reviewer.id), permissionIds: [], languages: ['de'] },
				error: /active languages/,
			},
			{
				project,
				grant: { roleId: Number(admin.id), permissionIds: [], languages: [] },
				error: /role is no longer available/,
			},
			{
				project,
				grant: { roleId: null, permissionIds: [Number(permission.id), Number(blocked.id)], languages: [] },
				error: /valid permission/,
			},
		];

		for (const { project: scope, grant, error } of cases) {
			await assert.rejects(async () => memberships.create({ user, project: scope, grant }), error);
			await assert.rejects(
				async () => invitations.create({ email: user.email, project: scope, grant, invitedBy }),
				error,
			);
		}

		assert.isNull(await memberships.findFor(user, project));
		assert.isNull(await memberships.findFor(user, null));

		const pending = await Invitation.query().where('email', user.email);

		assert.deepEqual(
			pending.map(({ id }) => id),
			[original.id],
		);
	});

	test('transfers a reviewer grant unchanged after the inviter loses management access', async ({ assert }) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'fr' }, { languageCode: 'de' }]);

		const actor = await createUserWithGrants(['members.manage', 'project.view', 'translation.review'], project);
		const reviewer = await createRole('reviewer', 'Reviewer');

		await Acl.role(reviewer).sync(['project.view', 'translation.review']);

		const issued = await invitations.invite(
			project,
			{
				email: 'reviewer@example.test',
				delivery: 'link',
				mode: 'role',
				roleId: Number(reviewer.id),
				languages: ['fr', 'de'],
			},
			actor,
		);

		assert.isTrue(issued.success);

		const invitation = await Invitation.findByOrFail('email', 'reviewer@example.test');
		const actorMembership = await memberships.findFor(actor, project);

		assert.exists(actorMembership);

		if (!actorMembership) {
			throw new Error('Expected the inviter membership.');
		}

		await memberships.remove(actorMembership, actor);

		const accepted = await invitations.accept(invitation.token, { name: 'Reviewer', password: 'secret123' });

		if (!accepted.success) {
			throw new Error(accepted.failure);
		}

		await accepted.membership.load('permissions');
		await accepted.membership.load('languages');

		assert.equal(accepted.membership.roleId, Number(reviewer.id));
		assert.isEmpty(accepted.membership.permissions);
		assert.sameMembers(
			accepted.membership.languages.map(({ languageCode }) => languageCode),
			['fr', 'de'],
		);
		assert.equal(accepted.membership.projectId, project.id);
		assert.isNotNull(accepted.invitation.acceptedAt);
	});

	test('rejects malformed legacy invitation grants without claiming or creating accounts', async ({
		assert,
		client,
	}) => {
		const project = await ProjectFactory.create();
		const reviewer = await createRole('reviewer', 'Reviewer');
		const viewer = await createViewerRole();
		const permission = await Acl.permission().create({ slug: 'key.rename', title: 'Rename keys' });
		const author = await UserFactory.create();
		const cases = [
			{ projectId: null, roleId: null, permissions: [], languages: [] },
			{ projectId: null, roleId: Number(viewer.id), permissions: [Number(permission.id)], languages: [] },
			{ projectId: null, roleId: Number(reviewer.id), permissions: [], languages: ['fr'] },
			{ projectId: project.id, roleId: Number(reviewer.id), permissions: [], languages: [] },
		];

		for (const [index, grant] of cases.entries()) {
			const invitation = await Invitation.create({
				email: `legacy-${index}@example.test`,
				projectId: grant.projectId,
				roleId: grant.roleId,
				token: `legacy-grant-${index}`,
				invitedByUserId: author.id,
				expiresAt: DateTime.now().plus({ days: 1 }),
			});

			await invitation.related('permissions').sync(grant.permissions);
			await invitation.related('languages').createMany(grant.languages.map((languageCode) => ({ languageCode })));

			const page = await client.get(`/invitations/${invitation.token}`).withInertia();

			page.assertInertiaComponent('invitations/invalid');
			assert.deepEqual(await invitations.accept(invitation.token, { name: 'Legacy', password: 'secret123' }), {
				success: false,
				failure: 'grant_unavailable',
			});
			assert.isNull(await User.findBy('email', invitation.email));

			await invitation.refresh();

			assert.isNull(invitation.acceptedAt);
		}
	});

	test('transfers the eligible permissions of a previously valid custom invitation', async ({ assert }) => {
		const active = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
		const revoked = await Acl.permission().create({ slug: 'key.rename', title: 'Rename keys' });
		const invitation = await invitations.create({
			email: 'custom@example.test',
			project: null,
			grant: { roleId: null, permissionIds: [Number(active.id), Number(revoked.id)], languages: [] },
			invitedBy: await UserFactory.create(),
		});

		await Permission.create({
			slug: revoked.slug,
			allowed: false,
			scope: 'default',
			entityType: '*',
			entityId: null,
		});

		const result = await invitations.accept(invitation.token, { name: 'Custom', password: 'secret123' });

		if (!result.success) {
			throw new Error(result.failure);
		}

		await result.membership.load('permissions');

		assert.deepEqual(
			result.membership.permissions.map(({ id }) => Number(id)),
			[Number(active.id)],
		);
	});
	test('combines global and project membership grants in either invitation order', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const other = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'fr' }, { languageCode: 'de' }]);

		const actor = await createUserWithGrants(['members.manage', 'project.view', 'translation.review']);
		const viewer = await createViewerRole();
		const reviewer = await createRole('reviewer', 'Reviewer');

		await Acl.role(reviewer).sync(['project.view', 'translation.review']);

		const global = { project: null, roleId: Number(viewer.id), languages: [] };
		const local = { project, roleId: Number(reviewer.id), languages: ['fr'] };
		const resolver = new PermissionResolver();

		for (const order of [
			[global, local],
			[local, global],
		]) {
			const user = await UserFactory.create();

			for (const grant of order) {
				const issued = await invitations.invite(
					grant.project,
					{
						email: user.email,
						mode: 'role',
						delivery: 'link',
						roleId: grant.roleId,
						languages: grant.languages,
					},
					actor,
				);

				assert.isTrue(issued.success);

				const invitation = await Invitation.query().where('email', user.email).whereNull('acceptedAt').firstOrFail();
				const accepted = await invitations.accept(invitation.token, user);

				assert.isTrue(accepted.success);
			}

			assert.exists(await memberships.findFor(user, null));
			assert.exists(await memberships.findFor(user, project));
			assert.isTrue(await resolver.can(user, 'project.view', other));
			assert.isTrue(
				await resolver.canForLanguage({ user, project, permission: 'translation.review', languageCode: 'fr' }),
			);
			assert.isFalse(
				await resolver.canForLanguage({ user, project, permission: 'translation.review', languageCode: 'de' }),
			);
			assert.isFalse(await resolver.can(user, 'translation.review', other));

			const duplicate = await invitations.invite(
				project,
				{
					email: user.email,
					delivery: 'link',
					mode: 'role',
					roleId: Number(reviewer.id),
					languages: ['fr'],
				},
				actor,
			);

			assert.deepEqual(duplicate, { success: false, error: 'This person is already a member of this project' });
		}
	});
});
