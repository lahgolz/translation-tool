import { useRouter } from '@adonisjs/inertia/react';
import { CopyIcon, MailIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import type { Data } from '#generated/data';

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
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { TableCell, TableRow } from '~/components/ui/table';
import { formatDate } from '~/lib/utils';

interface InvitationRowProps {
	invitation: Data.Memberships.Invitation;
	copyUrl: string;
	resendUrl: string;
	destroyUrl: string;
}

async function retrieveInvitationLink(url: string) {
	const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });

	if (!response.ok || response.redirected) {
		return null;
	}

	const data: unknown = await response.json();

	if (!data || typeof data !== 'object' || !('url' in data) || typeof data.url !== 'string') {
		throw new Error('Invalid invitation link response');
	}

	return data.url;
}

export function InvitationRow({ invitation, copyUrl, resendUrl, destroyUrl }: InvitationRowProps) {
	const router = useRouter();

	const [deleteOpen, setDeleteOpen] = useState(false);
	const [resending, setResending] = useState(false);
	const [copying, setCopying] = useState(false);
	const [manualLink, setManualLink] = useState<string | null>(null);
	const [removing, setRemoving] = useState(false);

	const handleResend = () => {
		setResending(true);

		router.visit(
			{ href: resendUrl },
			{ method: 'post', preserveScroll: true, preserveState: true, onFinish: () => setResending(false) },
		);
	};

	const copyToClipboard = async (url: string) => {
		try {
			await navigator.clipboard.writeText(url);

			setManualLink(null);

			toast.success('Invitation link copied');
		} catch {
			setManualLink(url);
		}
	};

	const handleCopyLink = async () => {
		setCopying(true);

		try {
			const url = await retrieveInvitationLink(copyUrl);

			if (url === null) {
				toast.error('This invitation link is no longer active.');
			} else {
				await copyToClipboard(url);
			}
		} catch {
			toast.error('Could not retrieve the invitation link. Please try again.');
		}

		setCopying(false);
	};

	const handleRemove = () => {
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
					<span className="font-medium">{invitation.email}</span>

					{invitation.invitedBy && (
						<span className="text-muted-foreground text-xs">
							Invited by {invitation.invitedBy.name ?? invitation.invitedBy.email}
						</span>
					)}
				</div>
			</TableCell>

			<TableCell>
				{invitation.role ? (
					<Badge variant="secondary">{invitation.role.title}</Badge>
				) : (
					<span className="text-muted-foreground text-sm">
						{invitation.permissions.length} permission{invitation.permissions.length === 1 ? '' : 's'}
					</span>
				)}
			</TableCell>

			<TableCell>
				{invitation.languages.length > 0 ? (
					<div className="flex flex-wrap gap-1">
						{invitation.languages.map((code) => (
							<Badge key={code} variant="outline">
								{code}
							</Badge>
						))}
					</div>
				) : (
					<span className="text-muted-foreground text-sm"></span>
				)}
			</TableCell>

			<TableCell>
				{invitation.isExpired ? (
					<Badge variant="destructive">Expired</Badge>
				) : (
					<span className="text-muted-foreground text-sm">{formatDate(invitation.expiresAt)}</span>
				)}
			</TableCell>

			<TableCell>
				<div className="flex justify-end gap-1">
					{!invitation.isExpired && (
						<>
							<Button variant="ghost" size="icon-sm" onClick={handleResend} disabled={resending}>
								<MailIcon />
								<span className="sr-only">Resend email</span>
							</Button>

							<Button variant="ghost" size="icon-sm" onClick={handleCopyLink} disabled={copying}>
								<CopyIcon />
								<span className="sr-only">Copy invitation link</span>
							</Button>
						</>
					)}

					<Dialog open={manualLink !== null} onOpenChange={(open) => !open && setManualLink(null)}>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>Copy invitation link</DialogTitle>
								<DialogDescription>Select the link and copy it to share the invitation.</DialogDescription>
							</DialogHeader>

							<Input
								aria-label="Invitation link"
								readOnly
								value={manualLink ?? ''}
								onFocus={(event) => event.target.select()}
							/>

							<DialogFooter>
								<Button type="button" onClick={() => setManualLink(null)}>
									Done
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>

					<AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
						<AlertDialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
							<Trash2Icon />
							<span className="sr-only">Remove invitation</span>
						</AlertDialogTrigger>

						<AlertDialogContent>
							<AlertDialogHeader>
								<AlertDialogTitle>Remove invitation to {invitation.email}?</AlertDialogTitle>
								<AlertDialogDescription>This revokes the invitation link. This can't be undone.</AlertDialogDescription>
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
			</TableCell>
		</TableRow>
	);
}
