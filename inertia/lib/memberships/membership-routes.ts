export type MembershipScope = 'global' | 'project';

export function membershipUrls(scope: MembershipScope, projectSlug?: string) {
	const base = scope === 'global' ? '/admin' : `/projects/${projectSlug}`;

	return {
		inviteUrl: `${base}/invitations`,
		resendInvitationUrl: (id: number) => `${base}/invitations/${id}/resend`,
		destroyInvitationUrl: (id: number) => `${base}/invitations/${id}`,
		updateMembershipUrl: (id: number) => `${base}/memberships/${id}`,
		destroyMembershipUrl: (id: number) => `${base}/memberships/${id}`,
	};
}
