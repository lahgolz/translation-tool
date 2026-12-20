import database from '@adonisjs/lucid/services/db';
import { Acl, ModelRole, Permission } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';

import { UserFactory } from '#database/factories/user_factory';
import Invitation from '#memberships/models/invitation';
import Membership from '#memberships/models/membership';
import CreateAdminSeeder from '#permissions/database/seeders/create_admin_seeder';
import { DEFAULT_ROLES, PERMISSION, PERMISSION_DEFINITIONS } from '#permissions/lib/catalogue';
import Role from '#permissions/models/role';
import { reconcilePermissionCatalogue } from '#permissions/services/reconcile_permission_catalogue';
import env from '#start/env';
import { createUserWithGrants } from '#test-helpers/grants';
import User from '#users/models/user';

async function createMembersManager() {
	return createUserWithGrants(['members.manage']);
}

async function createPermission(slug: string, title: string) {
	return Acl.permission().create({ slug, title });
}

test.group('Roles admin', () => {
	test('requires authentication to list roles', async ({ client }) => {
		const response = await client.get('/admin').redirects(0);

		response.assertHeader('location', '/login');
	});

	test('rejects a user without the members.manage permission from the list', async ({ client }) => {
		const user = await UserFactory.create();

		const response = await client.get('/admin').loginAs(user).redirects(0);

		response.assertStatus(302);
		response.assertHeader('location', '/projects');
	});

	test('lists a role with its allowed permissions', async ({ client, assert }) => {
		const user = await createMembersManager();
		const permission = await createPermission('project.view', 'View projects');
		const denied = await createPermission('custom.denied', 'Denied permission');
		const role = await Acl.role().create({ slug: 'custom-role', title: 'Custom role' });

		await Role.query().where('id', role.id).update({ description: 'A custom role', isSystem: false });
		await Acl.role(role).sync([permission.slug, denied.slug]);
		await Acl.role(role).forbid(denied.slug);

		const response = await client.get('/admin').loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('admin/index');
		response.assertInertiaPropsContains({
			roles: [
				{
					slug: 'custom-role',
					title: 'Custom role',
					description: 'A custom role',
					isSystem: false,
					canDelete: true,
					permissions: [{ slug: 'project.view', title: 'View projects' }],
				},
			],
		});
		assert.notInclude(JSON.stringify(response.inertiaProps.roles), denied.slug);
	});

	test('opens the create role modal for an authorized user', async ({ client }) => {
		const user = await createMembersManager();

		const response = await client.get('/admin/roles/create').loginAs(user);

		response.assertStatus(200);
	});

	test('rejects the create role modal for a user without the members.manage permission', async ({ client }) => {
		const user = await UserFactory.create();

		const response = await client.get('/admin/roles/create').loginAs(user);

		response.assertStatus(403);
	});

	test('creates a custom role with the selected permissions', async ({ client, assert }) => {
		const user = await createMembersManager();

		await createPermission('project.view', 'View projects');
		await createPermission('project.manage', 'Manage projects');

		const response = await client
			.post('/admin/roles')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({
				name: 'Localization Lead',
				description: 'Leads localization efforts',
				'permissions[]': ['project.view'],
			});

		response.assertHeader('location', '/admin');

		const role = await Role.findByOrFail('slug', 'localization-lead');

		assert.equal(role.title, 'Localization Lead');
		assert.equal(role.description, 'Leads localization efforts');
		assert.isFalse(role.isSystem);

		const permissions = await Acl.role(role).permissions();

		assert.sameMembers(
			permissions.map((permission) => permission.slug),
			['project.view'],
		);
	});

	test('only assigns eligible permissions that exist', async ({ client, assert }) => {
		const user = await createMembersManager();

		await createPermission('project.view', 'View projects');

		const blocked = await createPermission('key.rename', 'Rename keys');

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

		await client
			.post('/admin/roles')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({
				name: 'Ghost role',
				'permissions[]': ['project.view', 'not.a.real.permission', 'key.rename', 'project.manage'],
			});

		const role = await Role.findByOrFail('slug', 'ghost-role');
		const permissions = await Acl.role(role).permissions();

		assert.sameMembers(
			permissions.map((permission) => permission.slug),
			['project.view'],
		);
	});

	test('generates a unique slug when role names collide', async ({ client, assert }) => {
		const user = await createMembersManager();

		await createPermission('project.view', 'View projects');

		await client
			.post('/admin/roles')
			.loginAs(user)
			.withCsrfToken()
			.form({ name: 'Localization Lead', 'permissions[]': ['project.view'] });
		await client
			.post('/admin/roles')
			.loginAs(user)
			.withCsrfToken()
			.form({ name: 'Localization Lead', 'permissions[]': ['project.view'] });

		const roles = await Role.query().where('title', 'Localization Lead').orderBy('id', 'asc');

		assert.lengthOf(roles, 2);
		assert.equal(roles[0].slug, 'localization-lead');
		assert.equal(roles[1].slug, 'localization-lead-2');
	});

	test('rejects role creation for a user without the members.manage permission', async ({ client }) => {
		const user = await UserFactory.create();

		const response = await client
			.post('/admin/roles')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Localization Lead', 'permissions[]': ['project.view'] });

		response.assertStatus(403);
	});

	test('validates role creation input', async ({ client }) => {
		const user = await createMembersManager();

		const response = await client
			.post('/admin/roles')
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/admin/roles/create')
			.json({ name: '', permissions: [] });

		response.assertInertiaPropsContains({
			errors: {
				name: 'The name field must be defined',
				permissions: 'The permissions field must have at least 1 items',
			},
		});
	});

	test('deletes a custom role', async ({ client, assert }) => {
		const user = await createMembersManager();
		const role = await Acl.role().create({ slug: 'custom-role-2', title: 'Custom role 2' });

		await Role.query().where('id', role.id).update({ isSystem: false });

		const response = await client.delete('/admin/roles/custom-role-2').loginAs(user).redirects(0).withCsrfToken();

		response.assertHeader('location', '/admin');

		const deleted = await Role.findBy('slug', 'custom-role-2');

		assert.isNull(deleted);
	});

	test('blocks retirement for memberships and live invitations then preserves terminal history', async ({
		client,
		assert,
	}) => {
		const manager = await createMembersManager();
		const role = await Acl.role().create({ slug: 'in-use', title: 'In use' });
		const user = await UserFactory.create();
		const membership = await Membership.create({ userId: user.id, roleId: Number(role.id) });
		const invitation = await Invitation.create({
			roleId: Number(role.id),
			email: 'pending@example.com',
			token: 'a'.repeat(64),
			expiresAt: DateTime.now().plus({ days: 1 }),
		});
		const remove = async () => client.delete('/admin/roles/in-use').loginAs(manager).redirects(0).withCsrfToken();

		const referenced = await remove();

		referenced.assertFlashMessage('error', 'Reassign or remove members using this role before deleting it.');

		await membership.delete();

		const pending = await remove();

		pending.assertFlashMessage('error', 'Revoke pending invitations using this role before deleting it.');

		invitation.expiresAt = DateTime.now().minus({ days: 1 });

		await invitation.save();

		const accepted = await Invitation.create({
			roleId: Number(role.id),
			email: 'accepted@example.com',
			token: 'b'.repeat(64),
			acceptedAt: DateTime.now(),
			expiresAt: DateTime.now().plus({ days: 1 }),
		});
		const revoked = await Invitation.create({
			roleId: Number(role.id),
			email: 'revoked@example.com',
			token: 'c'.repeat(64),
			expiresAt: DateTime.now().plus({ days: 1 }),
		});
		const stillPending = await remove();

		stillPending.assertFlashMessage('error', 'Revoke pending invitations using this role before deleting it.');

		await revoked.delete();

		const deleted = await remove();

		deleted.assertFlashMessage('success', 'Role deleted');
		assert.isNull(await Role.findBy('id', role.id));

		await invitation.refresh();

		assert.isNull(invitation.roleId);
		assert.isTrue(invitation.isExpired);

		await accepted.refresh();

		assert.isNull(accepted.roleId);
		assert.isTrue(accepted.isAccepted);
	});

	test('reconciles all built-in grants in place and preserves custom rows on rerun', async ({ assert }) => {
		const custom = await Acl.role().create({ slug: 'custom-translator', title: 'Custom translator' });
		const extra = await createPermission('custom.permission', 'Custom permission');

		await Acl.role(custom).sync([extra.slug]);
		await reconcilePermissionCatalogue();

		const viewer = await Role.findByOrFail('slug', 'viewer');
		const view = await Permission.findByOrFail('slug', PERMISSION.ViewProject);

		view.title = 'Old label';

		await view.save();
		await Acl.role(viewer).sync([extra.slug]);

		await reconcilePermissionCatalogue();

		const current = await Role.findByOrFail('slug', 'viewer');
		const currentView = await Permission.findByOrFail('slug', PERMISSION.ViewProject);

		assert.equal(current.id, viewer.id);
		assert.equal(currentView.id, view.id);
		assert.equal(currentView.title, 'View projects');
		assert.lengthOf(await Permission.query(), PERMISSION_DEFINITIONS.length + 1);

		for (const expected of DEFAULT_ROLES) {
			const role = await Role.findByOrFail('slug', expected.slug);
			const actual = await Acl.role(role).permissions();

			assert.isTrue(role.isSystem);
			assert.sameMembers(
				actual.map(({ slug }) => slug),
				[...expected.permissions],
			);
		}

		const customPermissions = await Acl.role(custom).permissions();

		assert.deepEqual(
			customPermissions.map(({ slug }) => slug),
			[extra.slug],
		);
	});

	test('retries admin provisioning after a failed role assignment', async ({ assert, cleanup }) => {
		const seeder = new CreateAdminSeeder(database.connection());
		const email = env.get('DEFAULT_ADMIN_EMAIL');

		env.set('DEFAULT_ADMIN_EMAIL', ` ${email.toUpperCase()} `);
		cleanup(() => env.set('DEFAULT_ADMIN_EMAIL', email));

		let shouldFailAssignment = true;
		const rejectAssignment = () => {
			if (shouldFailAssignment) {
				throw new Error('Role assignment failed');
			}
		};

		ModelRole.before('create', rejectAssignment);
		cleanup(() => {
			ModelRole.$hooks.remove('before:create', rejectAssignment);
		});

		await assert.rejects(async () => seeder.run(), 'Role assignment failed');
		assert.isNull(await User.findByEmail(email));
		assert.isNull(await Role.findBy('slug', 'admin'));

		shouldFailAssignment = false;

		await seeder.run();

		const admin = await User.findByOrFail('email', email.trim().toLowerCase());

		assert.isTrue(await admin.hasRole('admin'));

		await seeder.run();

		const seededAgain = await User.findByOrFail('email', email.trim().toLowerCase());

		assert.equal(seededAgain.id, admin.id);
	});

	test('does not provision an admin over an existing normalized account', async ({ assert, cleanup }) => {
		const existing = await UserFactory.merge({ email: 'existing-admin@example.test' }).create();
		const original = env.get('DEFAULT_ADMIN_EMAIL');

		env.set('DEFAULT_ADMIN_EMAIL', ' EXISTING-ADMIN@EXAMPLE.TEST ');
		cleanup(() => env.set('DEFAULT_ADMIN_EMAIL', original));

		const seeder = new CreateAdminSeeder(database.connection());

		await assert.rejects(
			async () => seeder.run(),
			'The default Admin email belongs to an existing account without the Admin role.',
		);

		assert.isFalse(await existing.hasRole('admin'));
		assert.lengthOf(await User.query().where('email', existing.email), 1);
	});

	test('rolls back catalogue changes when a custom role occupies a built-in name', async ({ assert }) => {
		const custom = await Acl.role().create({ slug: 'developer', title: 'My developer role' });

		await assert.rejects(async () => {
			await reconcilePermissionCatalogue();
		}, /developer.*conflicts/);

		const role = await Role.findOrFail(custom.id);

		assert.isFalse(role.isSystem);
		assert.equal(role.title, 'My developer role');
		assert.isNull(await Permission.findBy('slug', PERMISSION.ViewProject));
		assert.isNull(await Role.findBy('slug', 'viewer'));
	});

	test('refuses to delete a default role', async ({ client, assert }) => {
		const user = await createMembersManager();
		const role = await Acl.role().create({ slug: 'system-role', title: 'System role' });

		await Role.query().where('id', role.id).update({ isSystem: true });

		const response = await client.delete('/admin/roles/system-role').loginAs(user).redirects(0).withCsrfToken();

		response.assertStatus(403);

		const stillExists = await Role.findBy('slug', 'system-role');

		assert.isNotNull(stillExists);
	});

	test('protects the reserved admin role even without the system flag', async ({ client, assert }) => {
		const user = await createMembersManager();
		const role = await Acl.role().create({ slug: 'admin', title: 'Admin' });

		await Role.query().where('id', role.id).update({ isSystem: false });

		const response = await client.delete('/admin/roles/admin').loginAs(user).redirects(0).withCsrfToken();

		response.assertStatus(403);
		assert.isNotNull(await Role.findBy('slug', 'admin'));
	});

	test('rejects deleting a role for a user without the members.manage permission', async ({ client }) => {
		const user = await UserFactory.create();
		const role = await Acl.role().create({ slug: 'custom-role-3', title: 'Custom role 3' });

		await Role.query().where('id', role.id).update({ isSystem: false });

		const response = await client.delete('/admin/roles/custom-role-3').loginAs(user).redirects(0).withCsrfToken();

		response.assertStatus(403);
	});
});
