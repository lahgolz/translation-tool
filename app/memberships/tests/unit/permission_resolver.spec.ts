import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import { UserFactory } from '#database/factories/user_factory';
import PermissionResolver, { type MembershipGrant } from '#memberships/services/permission_resolver';
import type Project from '#projects/models/project';
import { grantMembership } from '#test-helpers/grants';
import type User from '#users/models/user';

const user = {} as User;
const project = {} as Project;

function resolverWith(grants: MembershipGrant[], admin = false) {
	const resolver = new PermissionResolver();
	resolver.isAdmin = async () => admin;
	resolver.grantsFor = async () => grants;

	return resolver;
}

test.group('PermissionResolver', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('allows administrators in every permission scope', async ({ assert }) => {
		const resolver = resolverWith([], true);

		assert.isTrue(await resolver.can(user, 'anything', project));
		assert.isTrue(await resolver.canInAnyScope(user, 'anything'));
		assert.equal(await resolver.permissionSlugs(user, project), 'all');
		assert.isTrue(await resolver.canForLanguage(user, 'anything', project, 'fr'));
		assert.isNull(await resolver.languagesFor(user, 'anything', project));
	});

	test('matches any requested permission across grants', async ({ assert }) => {
		const persistedUser = await UserFactory.create();
		await grantMembership(persistedUser, ['project.view']);

		const resolver = resolverWith([
			{ permissions: new Set(['project.view']), languages: null },
			{ permissions: new Set(['key.rename']), languages: ['fr'] },
		]);

		assert.isTrue(await resolver.can(user, ['missing', 'key.rename'], project));
		assert.isFalse(await resolver.can(user, 'missing', project));
		assert.isTrue(await resolver.canInAnyScope(persistedUser, 'project.view'));
	});

	test('returns the union of permission slugs', async ({ assert }) => {
		const resolver = resolverWith([
			{ permissions: new Set(['project.view', 'key.rename']), languages: null },
			{ permissions: new Set(['key.rename', 'translation.update']), languages: ['fr'] },
		]);

		assert.deepEqual(
			[...((await resolver.permissionSlugs(user, project)) as Set<string>)],
			['project.view', 'key.rename', 'translation.update'],
		);
	});

	test('honors unrestricted and language-scoped grants', async ({ assert }) => {
		const resolver = resolverWith([
			{ permissions: new Set(['translation.update']), languages: ['fr', 'de'] },
			{ permissions: new Set(['translation.update']), languages: null },
		]);

		assert.isTrue(await resolver.canForLanguage(user, 'translation.update', project, 'fr'));
		assert.isTrue(await resolver.canForLanguage(user, 'translation.update', project, 'ja'));
		assert.isNull(await resolver.languagesFor(user, 'translation.update', project));
	});

	test('merges assigned languages and removes duplicates', async ({ assert }) => {
		const resolver = resolverWith([
			{ permissions: new Set(['translation.update']), languages: ['fr', 'de'] },
			{ permissions: new Set(['translation.update']), languages: ['de', 'es'] },
			{ permissions: new Set(['project.view']), languages: ['ja'] },
		]);

		assert.deepEqual(await resolver.languagesFor(user, 'translation.update', project), ['fr', 'de', 'es']);
	});
});
