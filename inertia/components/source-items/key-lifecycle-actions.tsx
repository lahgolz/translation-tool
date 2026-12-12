import { useRouter } from '@adonisjs/inertia/react';
import { useState } from 'react';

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
import { Button } from '~/components/ui/button';
import { Field, FieldLabel } from '~/components/ui/field';
import { Textarea } from '~/components/ui/textarea';

const MIN_ARCHIVE_REASON_LENGTH = 3;

export function KeyLifecycleActions({
	project,
	keyItem,
	canArchive,
	canTrash,
	canRestore,
}: {
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	canArchive: boolean;
	canTrash: boolean;
	canRestore: boolean;
}) {
	const router = useRouter();
	const [archiveOpen, setArchiveOpen] = useState(false);
	const [archiveReason, setArchiveReason] = useState('');
	const [pending, setPending] = useState(false);

	const handleArchive = () => {
		setPending(true);

		router.visit(
			{ route: 'projects.keys.archive', routeParams: { projectId: project.id, id: keyItem.id } },
			{
				method: 'post',
				data: { reason: archiveReason },
				preserveScroll: true,
				preserveState: true,
				onSuccess: (page) => {
					if (page.flash.success) {
						setArchiveOpen(false);
					}
				},
				onFinish: () => setPending(false),
			},
		);
	};

	const handleTrash = () => {
		setPending(true);

		router.visit(
			{ route: 'projects.keys.trash', routeParams: { projectId: project.id, id: keyItem.id } },
			{ method: 'delete', preserveScroll: true, onFinish: () => setPending(false) },
		);
	};

	const handleRestore = () => {
		setPending(true);

		router.visit(
			{ route: 'projects.keys.restore', routeParams: { projectId: project.id, id: keyItem.id } },
			{ method: 'post', preserveScroll: true, onFinish: () => setPending(false) },
		);
	};

	return (
		<div className="flex gap-2">
			{canTrash && keyItem.lifecycleState === 'active' && (
				<Button variant="outline" onClick={handleTrash} disabled={pending}>
					Move to trash
				</Button>
			)}

			{canRestore && keyItem.lifecycleState !== 'active' && (
				<Button variant="outline" onClick={handleRestore} disabled={pending}>
					Restore
				</Button>
			)}

			{canArchive && keyItem.lifecycleState === 'active' && (
				<AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
					<AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>

					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Archive &quot;{keyItem.keyName}&quot;?</AlertDialogTitle>
							<AlertDialogDescription>
								Archived keys are hidden from the active editor and excluded from export by default. You can restore it
								later.
							</AlertDialogDescription>
						</AlertDialogHeader>

						<Field>
							<FieldLabel htmlFor="archiveReason">Reason</FieldLabel>
							<Textarea
								id="archiveReason"
								value={archiveReason}
								onChange={(event) => setArchiveReason(event.target.value)}
								minLength={3}
							/>
						</Field>

						<AlertDialogFooter>
							<AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
							<AlertDialogAction
								variant="destructive"
								disabled={pending || archiveReason.trim().length < MIN_ARCHIVE_REASON_LENGTH}
								onClick={handleArchive}
							>
								Archive key
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</div>
	);
}
