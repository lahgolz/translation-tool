import { UsersIcon } from 'lucide-react';

import type { Data } from '#generated/data';

import { InvitationRow } from '~/components/memberships/invitation-row';
import { InviteMemberDialog } from '~/components/memberships/invite-member-dialog';
import { MembershipRow } from '~/components/memberships/membership-row';
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { membershipUrls, type MembershipScope } from '~/lib/memberships/membership-routes';

interface MembershipsPanelProps {
	scope: MembershipScope;
	projectSlug?: string;
	memberships: Data.Memberships.Membership[];
	invitations: Data.Memberships.Invitation[];
	roleOptions: Data.Memberships.AssignableRole[];
	permissionOptions: Data.Permissions.Permission[];
	projectLanguages: string[] | null;
	readOnlyMemberships?: Data.Memberships.Membership[];
}

const NO_READ_ONLY_MEMBERSHIPS: Data.Memberships.Membership[] = [];

export function MembershipsPanel({
	scope,
	projectSlug,
	memberships,
	invitations,
	roleOptions,
	permissionOptions,
	projectLanguages,
	readOnlyMemberships = NO_READ_ONLY_MEMBERSHIPS,
}: MembershipsPanelProps) {
	const { inviteUrl, resendInvitationUrl, destroyInvitationUrl, updateMembershipUrl, destroyMembershipUrl } =
		membershipUrls(scope, projectSlug);

	const hasMembers = memberships.length > 0 || readOnlyMemberships.length > 0;

	return (
		<div className="flex flex-col gap-4">
			<div className="flex justify-end">
				<InviteMemberDialog
					inviteUrl={inviteUrl}
					roleOptions={roleOptions}
					permissionOptions={permissionOptions}
					projectLanguages={projectLanguages}
				/>
			</div>

			<Tabs defaultValue="members">
				<TabsList variant="line">
					<TabsTrigger value="members">Members</TabsTrigger>
					<TabsTrigger value="invitations">
						Invitations{invitations.length > 0 ? ` (${invitations.length})` : ''}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="members" className="pt-4">
					{hasMembers ? (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>User</TableHead>
									<TableHead>Access</TableHead>
									<TableHead>Languages</TableHead>
									<TableHead>Joined</TableHead>
									<TableHead />
								</TableRow>
							</TableHeader>

							<TableBody>
								{readOnlyMemberships.map((membership) => (
									<MembershipRow
										key={`global-${membership.id}`}
										membership={membership}
										roleOptions={roleOptions}
										permissionOptions={permissionOptions}
										projectLanguages={null}
									/>
								))}

								{memberships.map((membership) => (
									<MembershipRow
										key={membership.id}
										membership={membership}
										roleOptions={roleOptions}
										permissionOptions={permissionOptions}
										projectLanguages={projectLanguages}
										updateUrl={updateMembershipUrl(membership.id)}
										destroyUrl={destroyMembershipUrl(membership.id)}
									/>
								))}
							</TableBody>
						</Table>
					) : (
						<Empty>
							<EmptyMedia variant="icon">
								<UsersIcon />
							</EmptyMedia>
							<EmptyTitle>No members yet</EmptyTitle>
							<EmptyDescription>Invite a user to grant them access.</EmptyDescription>
						</Empty>
					)}
				</TabsContent>

				<TabsContent value="invitations" className="pt-4">
					{invitations.length > 0 ? (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Email</TableHead>
									<TableHead>Access</TableHead>
									<TableHead>Languages</TableHead>
									<TableHead>Expires</TableHead>
									<TableHead />
								</TableRow>
							</TableHeader>

							<TableBody>
								{invitations.map((invitation) => (
									<InvitationRow
										key={invitation.id}
										invitation={invitation}
										resendUrl={resendInvitationUrl(invitation.id)}
										destroyUrl={destroyInvitationUrl(invitation.id)}
									/>
								))}
							</TableBody>
						</Table>
					) : (
						<Empty>
							<EmptyMedia variant="icon">
								<UsersIcon />
							</EmptyMedia>
							<EmptyTitle>No pending invitations</EmptyTitle>
							<EmptyDescription>Invitations you send will show up here until they're accepted.</EmptyDescription>
						</Empty>
					)}
				</TabsContent>
			</Tabs>
		</div>
	);
}
