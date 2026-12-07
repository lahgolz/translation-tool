import { Form } from '@adonisjs/inertia/react';
import { CopyIcon, UserPlusIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import type { Data } from '#generated/data';

import { GrantFields, type GrantValue } from '~/components/memberships/grant-fields';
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
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';

const DELIVERY_OPTIONS = [
	{ value: 'email' as const, label: 'Send email' },
	{ value: 'link' as const, label: 'Copy link' },
];

type DeliveryOption = (typeof DELIVERY_OPTIONS)[number];

const EMPTY_GRANT: GrantValue = { mode: 'role', roleId: null, permissions: [], languages: [] };

interface InviteMemberDialogProps {
	inviteUrl: string;
	roleOptions: Data.Memberships.AssignableRole[];
	permissionOptions: Data.Permissions.Permission[];
	projectLanguages: string[] | null;
}

export function InviteMemberDialog({
	inviteUrl,
	roleOptions,
	permissionOptions,
	projectLanguages,
}: InviteMemberDialogProps) {
	const [open, setOpen] = useState(false);
	const [grant, setGrant] = useState(EMPTY_GRANT);
	const [delivery, setDelivery] = useState(DELIVERY_OPTIONS[0]);
	const [email, setEmail] = useState('');
	const [createdUrl, setCreatedUrl] = useState<string | null>(null);

	const handleOpenChange = (isOpen: boolean) => {
		setOpen(isOpen);

		if (isOpen) {
			return;
		}

		setGrant(EMPTY_GRANT);
		setDelivery(DELIVERY_OPTIONS[0]);
		setEmail('');
		setCreatedUrl(null);
	};

	const handleCopyCreatedUrl = async () => {
		if (!createdUrl) {
			return;
		}

		await navigator.clipboard.writeText(createdUrl);

		toast.success('Invitation link copied');
	};

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogTrigger render={<Button />}>
				<UserPlusIcon data-icon="inline-start" />
				Invite user
			</DialogTrigger>

			<DialogContent className="sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>{createdUrl ? 'Invitation link created' : 'Invite user'}</DialogTitle>
					{!createdUrl && (
						<DialogDescription>
							{projectLanguages === null
								? 'This invitation grants access to all current and future projects.'
								: 'This invitation grants access to this project only.'}
						</DialogDescription>
					)}
				</DialogHeader>

				{createdUrl ? (
					<FieldGroup className="gap-6">
						<Field>
							<FieldLabel htmlFor="created-invitation-url">Link</FieldLabel>
							<div className="flex gap-2">
								<Input
									id="created-invitation-url"
									readOnly
									value={createdUrl}
									onFocus={(event) => event.target.select()}
								/>

								<Button type="button" variant="outline" size="icon" onClick={handleCopyCreatedUrl}>
									<CopyIcon />
									<span className="sr-only">Copy invitation link</span>
								</Button>
							</div>
						</Field>

						<DialogFooter>
							<Button type="button" onClick={() => handleOpenChange(false)}>
								Done
							</Button>
						</DialogFooter>
					</FieldGroup>
				) : (
					<Form
						action={{ url: inviteUrl, method: 'post' }}
						onSuccess={(page) => {
							if (delivery.value === 'link') {
								const invitations = (page.props as { invitations?: Data.Memberships.Invitation[] }).invitations;

								setCreatedUrl(invitations?.find((invitation) => invitation.email === email)?.url ?? null);
							} else {
								handleOpenChange(false);
							}
						}}
					>
						{({ errors, processing }) => (
							<FieldGroup className="grid gap-x-4 gap-y-6 sm:grid-cols-[2fr_1fr]">
								<Field data-invalid={errors.email ? true : undefined}>
									<FieldLabel htmlFor="email">Email</FieldLabel>
									<Input
										id="email"
										name="email"
										type="email"
										value={email}
										onChange={(event) => setEmail(event.target.value)}
										aria-invalid={errors.email ? true : undefined}
									/>

									{errors.email && <FieldError>{errors.email}</FieldError>}
								</Field>

								<Field>
									<FieldLabel htmlFor="delivery">Delivery</FieldLabel>
									<Select
										name="delivery"
										value={delivery}
										onValueChange={(next: DeliveryOption | null) => next && setDelivery(next)}
										itemToStringLabel={(option: DeliveryOption) => option.label}
										itemToStringValue={(option: DeliveryOption) => option.value}
									>
										<SelectTrigger id="delivery">
											<SelectValue />
										</SelectTrigger>

										<SelectContent>
											<SelectGroup>
												{DELIVERY_OPTIONS.map((option) => (
													<SelectItem key={option.value} value={option}>
														{option.label}
													</SelectItem>
												))}
											</SelectGroup>
										</SelectContent>
									</Select>
								</Field>

								<FieldGroup className="gap-4 sm:col-span-2">
									<GrantFields
										value={grant}
										onValueChange={setGrant}
										roleOptions={roleOptions}
										permissionOptions={permissionOptions}
										projectLanguages={projectLanguages}
										errors={errors}
									/>
								</FieldGroup>

								<DialogFooter className="sm:col-span-2">
									<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
										Cancel
									</DialogClose>
									<Button
										type="submit"
										disabled={
											processing || (grant.mode === 'role' ? grant.roleId === null : grant.permissions.length === 0)
										}
									>
										Send invitation
									</Button>
								</DialogFooter>
							</FieldGroup>
						)}
					</Form>
				)}
			</DialogContent>
		</Dialog>
	);
}
