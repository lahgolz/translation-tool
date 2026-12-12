import { Form, useRouter } from '@adonisjs/inertia/react';
import { PencilIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import type { Data } from '#generated/data';

import { GrantFields, type GrantValue } from '~/components/memberships/grant-fields';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from '~/components/ui/dialog';
import { FieldGroup } from '~/components/ui/field';
import { TableCell, TableRow } from '~/components/ui/table';
import { formatDate } from '~/lib/utils';

interface MembershipRowProps {
	membership: Data.Memberships.Membership;
	roleOptions: Data.Memberships.AssignableRole[];
	permissionOptions: Data.Permissions.Permission[];
	updateUrl?: string;
	destroyUrl?: string;
}

function grantValueFrom(membership: Data.Memberships.Membership): GrantValue {
	return {
		mode: membership.role ? 'role' : 'permissions',
		roleId: membership.role ? Number(membership.role.id) : null,
		permissions: membership.permissions.map((permission) => permission.slug),
		languages: membership.languages,
	};
}

export function MembershipRow({
	membership,
	roleOptions,
	permissionOptions,
	updateUrl,
	destroyUrl,
}: MembershipRowProps) {
	const router = useRouter();

	const [editOpen, setEditOpen] = useState(false);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [removing, setRemoving] = useState(false);
	const [grant, setGrant] = useState<GrantValue>(() => grantValueFrom(membership));

	const retainedPermissions = membership.permissions.filter(({ slug }) =>
		permissionOptions.every((option) => option.slug !== slug),
	);

	const handleEditOpenChange = (isOpen: boolean) => {
		setEditOpen(isOpen);

		if (isOpen) {
			setGrant(grantValueFrom(membership));
		}
	};

	const handleRemove = () => {
		if (!destroyUrl) {
			return;
		}

		setRemoving(true);

		router.visit(
			{ href: destroyUrl },
			{
				method: 'delete',
				preserveScroll: true,
				preserveState: true,
				onSuccess: (page) => {
					if (page.flash.success) {
						setDeleteOpen(false);
					}
				},
				onFinish: () => setRemoving(false),
			},
		);
	};

	return (
		<TableRow>
			<TableCell>
				<div className="flex flex-col">
					<span className="font-medium">{membership.user.name ?? membership.user.email}</span>
					{membership.user.name && <span className="text-muted-foreground text-xs">{membership.user.email}</span>}
				</div>
			</TableCell>

			<TableCell>
				{membership.role ? (
					<Badge variant="secondary">{membership.role.title}</Badge>
				) : (
					<span className="text-muted-foreground text-sm">
						{membership.permissions.length} permission{membership.permissions.length === 1 ? '' : 's'}
					</span>
				)}
			</TableCell>

			<TableCell>
				{membership.languages.length > 0 ? (
					<div className="flex flex-wrap gap-1">
						{membership.languages.map((code) => (
							<Badge key={code} variant="outline">
								{code}
							</Badge>
						))}
					</div>
				) : (
					<span className="text-muted-foreground text-sm"></span>
				)}
			</TableCell>

			<TableCell className="text-muted-foreground text-sm">{formatDate(membership.createdAt)}</TableCell>

			<TableCell>
				{updateUrl && destroyUrl ? (
					<div className="flex justify-end gap-1">
						<Dialog open={editOpen} onOpenChange={handleEditOpenChange}>
							<DialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
								<PencilIcon />
								<span className="sr-only">Edit access</span>
							</DialogTrigger>

							<DialogContent>
								<DialogHeader>
									<DialogTitle>Edit access</DialogTitle>
									<DialogDescription>{membership.user.name ?? membership.user.email}</DialogDescription>
								</DialogHeader>

								<Form
									action={{ url: updateUrl, method: 'put' }}
									onSuccess={(page) => {
										if (page.flash.success) {
											setEditOpen(false);
										}
									}}
								>
									{({ errors, processing }) => (
										<FieldGroup className="gap-6">
											<GrantFields
												value={grant}
												onValueChange={setGrant}
												roleOptions={roleOptions}
												permissionOptions={permissionOptions}
												errors={errors}
											/>

											{retainedPermissions.length > 0 && (
												<div className="text-muted-foreground space-y-1 text-sm">
													<p>
														{grant.mode === 'role'
															? 'Assigning a role replaces these existing permissions.'
															: 'These existing permissions are kept when you save.'}
													</p>

													<ul className="list-inside list-disc">
														{retainedPermissions.map(({ id, slug, title }) => (
															<li key={id}>{title ?? slug}</li>
														))}
													</ul>
												</div>
											)}

											<DialogFooter>
												<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
													Cancel
												</DialogClose>
												<Button
													type="submit"
													disabled={
														processing ||
														(grant.mode === 'role' ? grant.roleId === null : grant.permissions.length === 0)
													}
												>
													Save changes
												</Button>
											</DialogFooter>
										</FieldGroup>
									)}
								</Form>
							</DialogContent>
						</Dialog>

						<AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
							<AlertDialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
								<Trash2Icon />
								<span className="sr-only">Remove membership</span>
							</AlertDialogTrigger>

							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>Remove {membership.user.name ?? membership.user.email}?</AlertDialogTitle>
									<AlertDialogDescription>
										This removes their access {membership.isGlobal ? 'to all projects' : 'to this project'} unless
										another membership still grants it.
									</AlertDialogDescription>
								</AlertDialogHeader>

								<AlertDialogFooter>
									<AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
									<AlertDialogAction variant="destructive" disabled={removing} onClick={handleRemove}>
										Remove
									</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
					</div>
				) : (
					<span className="text-muted-foreground text-xs">Managed globally</span>
				)}
			</TableCell>
		</TableRow>
	);
}
