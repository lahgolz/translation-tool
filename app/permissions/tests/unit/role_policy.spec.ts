import { test } from '@japa/runner';

import type Role from '#permissions/models/role';
import RolePolicy from '#permissions/policies/role_policy';

const rolePolicy = new RolePolicy();

test.group('RolePolicy', () => {
	test('allows deleting custom roles', ({ assert }) => {
		assert.isTrue(rolePolicy.canDelete({ isSystem: false } as Role));
	});

	test('protects system roles from deletion', ({ assert }) => {
		assert.isFalse(rolePolicy.canDelete({ isSystem: true } as Role));
	});
});
