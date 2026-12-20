import { urlFor } from '~/client';

export type MembershipScope = { kind: 'global' } | { kind: 'project'; projectId: number };

export function membershipUrls(scope: MembershipScope) {
	if (scope.kind === 'global') {
		return {
			inviteUrl: urlFor('admin.invitations.store'),
			copyInvitationUrl: (id: number) => urlFor('admin.invitations.link', { id }),
			resendInvitationUrl: (id: number) => urlFor('admin.invitations.resend', { id }),
			destroyInvitationUrl: (id: number) => urlFor('admin.invitations.destroy', { id }),
			updateMembershipUrl: (id: number) => urlFor('admin.memberships.update', { id }),
			destroyMembershipUrl: (id: number) => urlFor('admin.memberships.destroy', { id }),
		};
	}

	const { projectId } = scope;

	return {
		inviteUrl: urlFor('projects.invitations.store', { projectId }),
		copyInvitationUrl: (id: number) => urlFor('projects.invitations.link', { projectId, id }),
		resendInvitationUrl: (id: number) => urlFor('projects.invitations.resend', { projectId, id }),
		destroyInvitationUrl: (id: number) => urlFor('projects.invitations.destroy', { projectId, id }),
		updateMembershipUrl: (id: number) => urlFor('projects.memberships.update', { projectId, id }),
		destroyMembershipUrl: (id: number) => urlFor('projects.memberships.destroy', { projectId, id }),
	};
}
