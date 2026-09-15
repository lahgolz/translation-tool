import { test } from '@japa/runner';

import InviteMemberAction, { type InviteMemberInput } from '#memberships/actions/invite_member_action';
import type Invitation from '#memberships/models/invitation';
import GrantService from '#memberships/services/grant_service';
import type { GrantResult, ResolvedGrant } from '#memberships/services/grant_service';
import type InvitationService from '#memberships/services/invitation_service';
import type MembershipService from '#memberships/services/membership_service';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

const project = { id: 7 } as Project;
const actor = { id: 3 } as User;
const input: InviteMemberInput = {
	email: 'invitee@example.com',
	delivery: 'link',
	mode: 'permissions',
	permissions: ['project.view'],
};
const grant: ResolvedGrant = { roleId: null, permissionIds: [11], languages: [] };
const invitation = { id: 21, token: 'token' } as Invitation;

type CreateInvitationInput = { email: string; project: Project | null; grant: ResolvedGrant; invitedBy: User };
type ActionDependencies = {
	findUserByEmail: (email: string) => Promise<User | null>;
	hasAccess: (user: User, project: Project | null) => Promise<boolean>;
	resolve: (project: Project | null, data: InviteMemberInput, actor: User) => Promise<GrantResult>;
	create: (input: CreateInvitationInput) => Promise<Invitation>;
	sendEmail: (invitation: Invitation) => Promise<void>;
};

function makeAction(overrides: Partial<ActionDependencies> = {}) {
	const dependencies: ActionDependencies = {
		findUserByEmail: async () => null,
		hasAccess: async () => false,
		resolve: async () => ({ success: true, grant }),
		create: async () => invitation,
		sendEmail: async () => undefined,
		...overrides,
	};

	return new InviteMemberAction(
		{ resolve: dependencies.resolve } as unknown as GrantService,
		{
			findUserByEmail: dependencies.findUserByEmail,
			create: dependencies.create,
			sendEmail: dependencies.sendEmail,
		} as unknown as InvitationService,
		{ hasAccess: dependencies.hasAccess } as unknown as MembershipService,
	);
}

test.group('InviteMemberAction', () => {
	test('returns an already-member error without resolving or creating an invitation', async ({ assert }) => {
		let resolved = false;
		let created = false;
		const invitedUser = { id: 4, email: input.email } as User;
		const action = makeAction({
			findUserByEmail: async () => invitedUser,
			hasAccess: async () => true,
			resolve: async () => {
				resolved = true;
				return { success: true, grant };
			},
			create: async () => {
				created = true;
				return invitation;
			},
		});

		const result = await action.handle(project, input, actor);

		assert.deepEqual(result, {
			success: false,
			error: 'This person is already a member of this project',
		});
		assert.isFalse(resolved);
		assert.isFalse(created);
	});

	test('returns a failed grant without creating or emailing an invitation', async ({ assert }) => {
		let created = false;
		let emailed = false;
		const failure: GrantResult = { success: false, error: 'You cannot grant that permission' };
		const action = makeAction({
			resolve: async () => failure,
			create: async () => {
				created = true;
				return invitation;
			},
			sendEmail: async () => {
				emailed = true;
			},
		});

		const result = await action.handle(null, input, actor);

		assert.deepEqual(result, failure);
		assert.isFalse(created);
		assert.isFalse(emailed);
	});

	test('creates a link invitation without sending email', async ({ assert }) => {
		let emailed = false;
		const action = makeAction({
			sendEmail: async () => {
				emailed = true;
			},
		});

		const result = await action.handle(project, input, actor);

		assert.deepEqual(result, { success: true, invitation, delivery: 'link' });
		assert.isFalse(emailed);
	});

	test('sends an email invitation when requested', async ({ assert }) => {
		let emailedInvitation: Invitation | null = null;
		const action = makeAction({
			sendEmail: async (value) => {
				emailedInvitation = value;
			},
		});

		const result = await action.handle(project, { ...input, delivery: 'email' }, actor);

		assert.deepEqual(result, { success: true, invitation, delivery: 'email' });
		assert.equal(emailedInvitation, invitation);
	});
});
