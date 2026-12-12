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
import { TableCell, TableRow } from '~/components/ui/table';
import { formatDate } from '~/lib/utils';

interface InvitationRowProps {
	invitation: Data.Memberships.Invitation;
	resendUrl: string;
	destroyUrl: string;
}

export function InvitationRow({ invitation, resendUrl, destroyUrl }: InvitationRowProps) {
	const router = useRouter();

	const [deleteOpen, setDeleteOpen] = useState(false);
	const [resending, setResending] = useState(false);
	const [removing, setRemoving] = useState(false);

	const handleResend = () => {
		setResending(true);

		router.visit({ href: resendUrl }, { method: 'post', preserveScroll: true, onFinish: () => setResending(false) });
	};

	const handleCopyLink = async () => {
		await navigator.clipboard.writeText(invitation.url);

		toast.success('Invitation link copied');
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

							<Button variant="ghost" size="icon-sm" onClick={handleCopyLink}>
								<CopyIcon />
								<span className="sr-only">Copy invitation link</span>
							</Button>
						</>
					)}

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
