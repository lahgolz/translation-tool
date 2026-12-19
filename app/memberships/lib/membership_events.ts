import type { RecordDomainEventInput } from '#common/services/domain_event_service';

import type Invitation from '../models/invitation.ts';
import type Membership from '../models/membership.ts';
import type { ResolvedGrant } from '../services/grant_service.ts';

export function normalizeGrant(grant: ResolvedGrant): ResolvedGrant {
	return {
		roleId: grant.roleId,
		permissionIds: [...grant.permissionIds].toSorted((left, right) => left - right),
		languages: [...grant.languages].toSorted((left, right) => left.localeCompare(right)),
	};
}

export function storedGrant(subject: Invitation | Membership): ResolvedGrant {
	return normalizeGrant({
		roleId: subject.roleId === null ? null : Number(subject.roleId),
		permissionIds: subject.permissions.map(({ id }) => Number(id)),
		languages: subject.languages.map(({ languageCode }) => languageCode),
	});
}

type InvitationEvent = {
	actorId: number;
	eventType: 'membership.invited' | 'membership.invitation_resent' | 'membership.invitation_revoked';
	summary: string;
	grant: ResolvedGrant;
	recipientUserId?: number;
	reason?: 'superseded' | 'membership_changed' | 'membership_removed' | 'removed';
	wasExpired?: boolean;
	delivery?: 'queued';
};

export function invitationEvent(
	invitation: Invitation,
	{ actorId, eventType, summary, grant, ...details }: InvitationEvent,
): RecordDomainEventInput {
	return {
		projectId: invitation.projectId,
		actorId,
		eventType,
		entityType: 'invitation',
		entityId: invitation.id,
		summary,
		metadata: {
			email: invitation.email,
			invitedByUserId: invitation.invitedByUserId,
			grant: normalizeGrant(grant),
			...details,
		},
	};
}
