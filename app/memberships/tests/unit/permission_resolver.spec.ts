import database from '@adonisjs/lucid/services/db';
import { Acl, ModelPermission, Permission } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { grantMembership, grantRole } from '#test-helpers/grants';
import { builtInRole } from '#test-helpers/roles';

import Membership from '../../models/membership.ts';
import { PermissionResolver } from '../../services/permission_resolver.ts';

test.group('PermissionResolver', () => {
	test('allows administrators in every permission scope', async ({ assert }) => {
		const user = await UserFactory.create();
		const project = await ProjectFactory.create();
		const admin = await builtInRole('admin');

		await user.assignRole(admin.slug);

		const resolver = new PermissionResolver();

		assert.isTrue(await resolver.can(user, 'anything', project));
		const access = await resolver.forScope(user, project);
		assert.isTrue(access.canAll(['anything', 'another']));
		assert.isTrue(await resolver.canForLanguage({ user, permission: 'anything', project, languageCode: 'fr' }));
		assert.isNull(await resolver.languagesFor(user, 'anything', project));
	});

	test('matches any requested permission across persisted global and project grants', async ({ assert }) => {
		const user = await UserFactory.create();
		const project = await ProjectFactory.create();

		await grantRole({ user, role: await builtInRole('viewer') });
		await grantRole({ user, role: await builtInRole('developer'), project });

		const resolver = new PermissionResolver();

		assert.isTrue(await resolver.can(user, ['missing', 'key.rename'], project));
		assert.isFalse(await resolver.can(user, 'key.rename'));
		assert.isFalse(await resolver.can(user, 'missing', project));
	});

	test('returns the union of permission slugs from persisted memberships', async ({ assert }) => {
		const user = await UserFactory.create();
		const project = await ProjectFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });
		await grantMembership(user, ['project.view', 'key.rename']);
		await grantRole({ user, role: await builtInRole('translator'), project, languages: ['fr'] });

		const access = await new PermissionResolver().forScope(user, project);

		assert.isTrue(access.canAll(['project.view', 'key.rename', 'translation.update']));
		assert.isFalse(access.canAll(['project.view', 'missing']));
	});

	test('honors unrestricted global grants even with scoped local roles and legacy global assignments', async ({
		assert,
	}) => {
		const user = await UserFactory.create();
		const project = await ProjectFactory.create();
		const translator = await builtInRole('translator');

		await project.related('languages').create({ languageCode: 'fr' });

		const global = await grantRole({ user, role: translator });

		await global.related('languages').create({ languageCode: 'fr' });
		await grantRole({ user, role: translator, project, languages: ['fr'] });

		const resolver = new PermissionResolver();

		assert.isTrue(
			await resolver.canForLanguage({ user, permission: 'translation.update', project, languageCode: 'fr' }),
		);
		assert.isTrue(
			await resolver.canForLanguage({ user, permission: 'translation.update', project, languageCode: 'ja' }),
		);
		assert.isNull(await resolver.languagesFor(user, 'translation.update', project));
	});

	test('limits a translator to the persisted language assignments and project scope', async ({ assert }) => {
		const user = await UserFactory.create();
		const project = await ProjectFactory.create();
		const other = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'fr' }, { languageCode: 'de' }]);
		await grantRole({ user, role: await builtInRole('translator'), project, languages: ['fr', 'de', 'fr'] });

		const resolver = new PermissionResolver();
		const languages = await resolver.languagesFor(user, 'translation.update', project);

		assert.deepEqual(
			languages?.toSorted((left, right) => left.localeCompare(right)),
			['de', 'fr'],
		);
		assert.isFalse(
			await resolver.canForLanguage({ user, permission: 'translation.update', project, languageCode: 'ja' }),
		);
		assert.isFalse(await resolver.can(user, 'translation.update', other));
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
