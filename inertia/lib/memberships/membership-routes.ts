export type MembershipScope = 'global' | 'project';

export function membershipUrls(scope: MembershipScope, projectId?: number) {
	const base = scope === 'global' ? '/admin' : `/projects/${projectId}`;

	return {
		inviteUrl: `${base}/invitations`,
		resendInvitationUrl: (id: number) => `${base}/invitations/${id}/resend`,
		destroyInvitationUrl: (id: number) => `${base}/invitations/${id}`,
		updateMembershipUrl: (id: number) => `${base}/memberships/${id}`,
		destroyMembershipUrl: (id: number) => `${base}/memberships/${id}`,
	};
}
