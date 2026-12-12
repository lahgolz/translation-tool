import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { useState } from 'react';

import type { Data } from '#generated/data';

import { PermissionPicker } from '~/components/permissions/permission-picker';
import { Button } from '~/components/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '~/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import type { FormErrors, InertiaProps } from '~/types';

type PageProps = InertiaProps<{ permissions: Data.Permissions.Permission[] }>;

export default function AdminRolesCreate({ permissions }: PageProps) {
	const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);

	return (
		<HeadlessModal>
			{({ close }) => (
				<Dialog open onOpenChange={(open) => !open && close()}>
					<DialogContent className="sm:max-w-2xl">
						<Form
							route="admin.roles.store"
							onSuccess={(page) => {
								if (page.flash.success) {
									close();
								}
							}}
						>
							{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
								<div className="flex flex-col gap-6">
									<DialogHeader>
										<DialogTitle>New role</DialogTitle>
										<DialogDescription>Name the role and choose the permissions it grants.</DialogDescription>
									</DialogHeader>

									<FieldGroup className="gap-6">
										<Field data-invalid={errors.name ? true : undefined}>
											<FieldLabel htmlFor="name">Name</FieldLabel>
											<Input id="name" name="name" aria-invalid={errors.name ? true : undefined} />

											{errors.name && <FieldError>{errors.name}</FieldError>}
										</Field>

										<Field data-invalid={errors.description ? true : undefined}>
											<FieldLabel htmlFor="description">Description</FieldLabel>
											<Textarea
												id="description"
												name="description"
												aria-invalid={errors.description ? true : undefined}
											/>

											{errors.description && <FieldError>{errors.description}</FieldError>}
										</Field>

										<Field data-invalid={errors.permissions ? true : undefined}>
											<FieldLabel htmlFor="permissions">Permissions</FieldLabel>
											<FieldDescription>
												Check individual permissions, or a group header to select the whole group.
											</FieldDescription>
											<PermissionPicker
												permissions={permissions}
												value={selectedPermissions}
												onValueChange={setSelectedPermissions}
											/>

											{errors.permissions && <FieldError>{errors.permissions}</FieldError>}
										</Field>
									</FieldGroup>

									<DialogFooter>
										<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
											Cancel
										</DialogClose>
										<Button type="submit" disabled={processing || selectedPermissions.length === 0}>
											Create role
										</Button>
									</DialogFooter>
								</div>
							)}
						</Form>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
