import database from '@adonisjs/lucid/services/db';
import { Acl, ModelPermission, Permission } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { UserFactory } from '#database/factories/user_factory';
import Project from '#projects/models/project';
import { grantMembership } from '#test-helpers/grants';
import User from '#users/models/user';

import Membership from '../../models/membership.ts';
import { PermissionResolver, type MembershipGrant } from '../../services/permission_resolver.ts';

const user = new User();
const project = new Project();

project.id = 1;

function resolverWith(grants: MembershipGrant[], isAdmin = false) {
	class FixtureResolver extends PermissionResolver {
		protected async load() {
			if (isAdmin) {
				return 'all' as const;
			}

			return new Map(grants.map((grant, index) => [index === 0 ? null : index, grant]));
		}
	}

	return new FixtureResolver();
}

test.group('PermissionResolver', () => {
	test('allows administrators in every permission scope', async ({ assert }) => {
		const resolver = resolverWith([], true);

		assert.isTrue(await resolver.can(user, 'anything', project));

		const access = await resolver.forScope(user, project);

		assert.isTrue(access.canAll(['anything', 'another']));
		assert.isTrue(await resolver.canForLanguage({ user, permission: 'anything', project, languageCode: 'fr' }));
		assert.isNull(await resolver.languagesFor(user, 'anything', project));
	});

	test('matches any requested permission across grants', async ({ assert }) => {
		const resolver = resolverWith([
			{ permissions: new Set(['project.view']), languages: null },
			{ permissions: new Set(['key.rename']), languages: ['fr'] },
		]);

		assert.isTrue(await resolver.can(user, ['missing', 'key.rename'], project));
		assert.isFalse(await resolver.can(user, 'missing', project));
	});

	test('returns the union of permission slugs', async ({ assert }) => {
		const resolver = resolverWith([
			{ permissions: new Set(['project.view', 'key.rename']), languages: null },
			{ permissions: new Set(['key.rename', 'translation.update']), languages: ['fr'] },
		]);
		const access = await resolver.forScope(user, project);

		assert.isTrue(access.canAll(['project.view', 'key.rename', 'translation.update']));
		assert.isFalse(access.canAll(['project.view', 'missing']));
	});

	test('honors unrestricted and language-scoped grants', async ({ assert }) => {
		const resolver = resolverWith([
			{ permissions: new Set(['translation.update']), languages: ['fr', 'de'] },
			{ permissions: new Set(['translation.update']), languages: null },
		]);

		assert.isTrue(
			await resolver.canForLanguage({ user, permission: 'translation.update', project, languageCode: 'fr' }),
		);
		assert.isTrue(
			await resolver.canForLanguage({ user, permission: 'translation.update', project, languageCode: 'ja' }),
		);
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

	test('uses the same eligible catalogue for role and custom membership access', async ({ assert }) => {
		const actor = await UserFactory.create();
		const roleActor = await UserFactory.create();
		const valid = await Acl.permission().create({ slug: 'project.view', title: 'View' });
		const blocked = await Acl.permission().create({ slug: 'key.rename', title: 'Rename' });
		const identity = { allowed: true, scope: 'default', entityType: '*', entityId: null };
		const scoped = await Permission.create({ ...identity, slug: 'project.manage', scope: 'other' });
		const entity = await Permission.create({ ...identity, slug: 'members.manage', entityType: 'projects' });
		const specific = await Permission.create({ ...identity, slug: 'key.create', entityId: 1 });
		const denied = await Permission.create({
			...identity,
			slug: blocked.slug,
			allowed: false,
			entityType: 'projects',
			entityId: 1,
		});
		const ids = [valid, blocked, scoped, entity, specific, denied].map(({ id }) => Number(id));
		const membership = await Membership.create({ userId: actor.id, projectId: null });

		await membership.related('permissions').sync(ids);

		const role = await Acl.role().create({ slug: 'mixed' });

		await Membership.create({ userId: roleActor.id, roleId: Number(role.id) });
		await ModelPermission.createMany(
			ids.map((permissionId) => ({
				modelId: role.id,
				modelType: 'roles',
				permissionId,
			})),
		);

		const resolver = new PermissionResolver();

		for (const member of [actor, roleActor]) {
			const access = await resolver.forScope(member);

			assert.isTrue(access.can(valid.slug));
			assert.isFalse(access.can([blocked.slug, scoped.slug, entity.slug, specific.slug]));
		}
	});

	test('reads fresh access inside a transaction without changing the request snapshot', async ({ assert }) => {
		const actor = await UserFactory.create();
		const membership = await grantMembership(actor, ['project.view']);
		const resolver = PermissionResolver.forRequest();

		assert.isTrue(await resolver.can(actor, 'project.view'));

		await database.transaction(async (client) => {
			membership.useTransaction(client);

			await membership.related('permissions').sync([]);

			const access = await resolver.forScope(actor, null, client);

			assert.isFalse(access.can('project.view'));
			assert.isTrue(await resolver.can(actor, 'project.view'));
		});

		resolver.refresh(actor);

		assert.isFalse(await resolver.can(actor, 'project.view'));
	});
});
