import { ModalLink } from 'adonis-inertia-modal/react';

import type { Data } from '#generated/data';

import { MembershipsPanel } from '~/components/memberships/memberships-panel';
import { RoleCard } from '~/components/permissions/role-card';
import { Button } from '~/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	memberships: Data.Memberships.Membership[];
	invitations: Data.Memberships.Invitation[];
	roles: Data.Permissions.Role[];
	roleOptions: Data.Memberships.AssignableRole[];
	permissionOptions: Data.Permissions.Permission[];
}>;

export default function AdminIndex({ memberships, invitations, roles, roleOptions, permissionOptions }: PageProps) {
	return (
		<div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
			<div>
				<h1 className="font-heading text-2xl font-medium">Members & Roles</h1>
				<p className="text-muted-foreground text-sm">
					Manage global access to every project, and the roles that access is built from.
				</p>
			</div>

			<Tabs defaultValue="members">
				<TabsList variant="line">
					<TabsTrigger value="members">Members</TabsTrigger>
					<TabsTrigger value="roles">Roles</TabsTrigger>
				</TabsList>

				<TabsContent value="members" className="pt-4">
					<MembershipsPanel
						scope="global"
						memberships={memberships}
						invitations={invitations}
						roleOptions={roleOptions}
						permissionOptions={permissionOptions}
						projectLanguages={null}
					/>
				</TabsContent>

				<TabsContent value="roles" className="pt-4">
					<div className="flex flex-col gap-4">
						<div className="flex justify-end">
							<ModalLink href="/admin/roles/create" as={Button}>
								New role
							</ModalLink>
						</div>

						<div className="flex flex-col gap-4">
							{roles.map((role) => (
								<RoleCard key={role.id} role={role} />
							))}
						</div>
					</div>
				</TabsContent>
			</Tabs>
		</div>
	);
}
