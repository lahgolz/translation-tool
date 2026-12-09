import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import Role from '#permissions/models/role';
import { RolePolicy } from '#permissions/policies/role_policy';

const rolePolicy = new RolePolicy();

test.group('RolePolicy', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('allows deleting custom roles', ({ assert }) => {
		const role = new Role();
		role.isSystem = false;

		assert.isTrue(rolePolicy.canDelete(role));
	});

	test('protects system roles from deletion', ({ assert }) => {
		const role = new Role();
		role.isSystem = true;

		assert.isFalse(rolePolicy.canDelete(role));
	});
});
