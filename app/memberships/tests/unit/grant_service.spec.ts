import app from '@adonisjs/core/services/app';
import { Acl, Permission } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { permissionOptions } from '#permissions/queries/permission_query';
import { createUserWithGrants, grantMembership } from '#test-helpers/grants';

import { GrantService } from '../../services/grant_service.ts';

const grantService = await app.container.make(GrantService);

async function createRoleWithPermissions(slug: string, permissions: string[] = []) {
	const role = await Acl.role().create({ slug, title: slug });

	await Acl.role(role).sync(permissions);

	return role;
}

test.group('GrantService', () => {
	test('rejects the administrator role', async ({ assert }) => {
		const actor = await UserFactory.create();
		const adminRole = await createRoleWithPermissions('admin');

		const result = await grantService.resolve({
			project: null,
			input: { mode: 'role', roleId: Number(adminRole.id) },
			actor,
		});

		assert.deepEqual(result, { success: false, error: 'Select a valid role' });
	});

	test('requires and validates languages for a project translator role', async ({ assert }) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const actor = await createUserWithGrants(['project.view', 'translation.update'], project);

		const translatorRole = await createRoleWithPermissions('translator', ['project.view', 'translation.update']);

		const missingLanguage = await grantService.resolve({
			project,
			input: { mode: 'role', roleId: Number(translatorRole.id) },
			actor,
		});

		assert.deepEqual(missingLanguage, {
			success: false,
			error: 'Select at least one language for the translator role',
		});

		const inactiveLanguage = await grantService.resolve({
			project,
			input: { mode: 'role', roleId: Number(translatorRole.id), languages: ['de'] },
			actor,
		});

		assert.deepEqual(inactiveLanguage, {
			success: false,
			error: 'Languages must be active languages of this project',
		});

		const valid = await grantService.resolve({
			project,
			input: { mode: 'role', roleId: Number(translatorRole.id), languages: ['fr', 'fr'] },
			actor,
		});

		assert.deepEqual(valid, {
			success: true,
			grant: { roleId: Number(translatorRole.id), permissionIds: [], languages: ['fr'] },
		});
	});

	test('ignores language selections for global roles', async ({ assert }) => {
		const actor = await createUserWithGrants(['project.view'], null);

		const viewerRole = await createRoleWithPermissions('viewer', ['project.view']);

		const result = await grantService.resolve({
			project: null,
			input: { mode: 'role', roleId: Number(viewerRole.id), languages: ['fr'] },
			actor,
		});

		assert.deepEqual(result, {
			success: true,
			grant: { roleId: Number(viewerRole.id), permissionIds: [], languages: [] },
		});
	});

	test('deduplicates known custom permissions and ignores unknown slugs', async ({ assert }) => {
		const actor = await UserFactory.create();
		const permission = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
		const membership = await grantMembership(actor, [], null);

		await membership.related('permissions').sync([Number(permission.id)]);

		const result = await grantService.resolve({
			project: null,
			input: { mode: 'permissions', permissions: ['project.view', 'project.view', 'missing.permission'] },
			actor,
		});

		assert.deepEqual(result, {
			success: true,
			grant: { roleId: null, permissionIds: [Number(permission.id)], languages: [] },
		});
	});

	test('rejects a grant above the actor permission ceiling', async ({ assert }) => {
		const actor = await createUserWithGrants(['project.view'], null);
		const manageable = await Acl.permission().create({ slug: 'project.manage', title: 'Manage projects' });

		const result = await grantService.resolve({
			project: null,
			input: { mode: 'permissions', permissions: ['project.manage'] },
			actor,
		});

		assert.deepEqual(result, { success: false, error: 'You cannot grant permissions you do not have' });
		assert.exists(manageable);
	});

	test('rejects denied and unsupported permission records even for administrators', async ({ assert }) => {
		const actor = await UserFactory.create();
		const admin = await createRoleWithPermissions('admin');

		await actor.assignRole(admin.slug);

		const allowed = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
		const blocked = await Acl.permission().create({ slug: 'key.rename', title: 'Rename keys' });

		await Permission.create({
			slug: blocked.slug,
			allowed: false,
			scope: 'default',
			entityType: '*',
			entityId: null,
		});
		await Permission.create({
			slug: 'project.manage',
			allowed: true,
			scope: 'other',
			entityType: '*',
			entityId: null,
		});
		await Permission.create({
			slug: allowed.slug,
			allowed: true,
			scope: 'other',
			entityType: '*',
			entityId: null,
		});

		const options = await permissionOptions();

		assert.deepEqual(
			options.map(({ id }) => Number(id)),
			[Number(allowed.id)],
		);

		const invalid = await grantService.resolve({
			project: null,
			input: { mode: 'permissions', permissions: [blocked.slug, 'project.manage'] },
			actor,
		});

		assert.deepEqual(invalid, { success: false, error: 'Select at least one permission' });

		const valid = await grantService.resolve({
			project: null,
			input: { mode: 'permissions', permissions: [allowed.slug, blocked.slug, 'project.manage'] },
			actor,
		});

		assert.deepEqual(valid, {
			success: true,
			grant: { roleId: null, permissionIds: [Number(allowed.id)], languages: [] },
		});
	});
});
