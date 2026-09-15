import { test } from '@japa/runner';

import UpdateMembershipAction from '#memberships/actions/update_membership_action';
import type Membership from '#memberships/models/membership';
import GrantService from '#memberships/services/grant_service';
import type { GrantResult, ResolvedGrant } from '#memberships/services/grant_service';
import type MembershipService from '#memberships/services/membership_service';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

const membership = { id: 12 } as Membership;
const project = { id: 7 } as Project;
const actor = { id: 3 } as User;
const grant: ResolvedGrant = { roleId: 4, permissionIds: [], languages: [] };

test.group('UpdateMembershipAction', () => {
	test('does not update the membership when grant resolution fails', async ({ assert }) => {
		let updated = false;
		const failure: GrantResult = { success: false, error: 'Select a valid role' };
		const action = new UpdateMembershipAction(
			{ resolve: async () => failure } as unknown as GrantService,
			{
				update: async () => {
					updated = true;
				},
			} as unknown as MembershipService,
		);

		const result = await action.handle(membership, project, { mode: 'role' }, actor);

		assert.deepEqual(result, failure);
		assert.isFalse(updated);
	});

	test('updates the membership with the resolved grant', async ({ assert }) => {
		let updatedMembership: Membership | null = null;
		let updatedGrant: ResolvedGrant | null = null;
		const success: GrantResult = { success: true, grant };
		const action = new UpdateMembershipAction(
			{ resolve: async () => success } as unknown as GrantService,
			{
				update: async (value: Membership, valueGrant: ResolvedGrant) => {
					updatedMembership = value;
					updatedGrant = valueGrant;
				},
			} as unknown as MembershipService,
		);

		const result = await action.handle(membership, project, { mode: 'role', roleId: 4 }, actor);

		assert.deepEqual(result, success);
		assert.equal(updatedMembership, membership);
		assert.deepEqual(updatedGrant, grant);
	});
});
