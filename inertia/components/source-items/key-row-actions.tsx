import { useRouter } from '@adonisjs/inertia/react';
import { Trash2Icon } from 'lucide-react';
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

export function KeyRowActions({
	project,
	keyItem,
	state,
	canTrash,
	canRestore,
}: {
	project: Data.Projects.Project;
	keyItem: Pick<Data.SourceItems.Key, 'id' | 'keyName'>;
	state: 'active' | 'archived' | 'trashed';
	canTrash: boolean;
	canRestore: boolean;
}) {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [pending, setPending] = useState(false);

	if (state === 'active' && canTrash) {
		const handleTrash = () => {
			setPending(true);

			router.visit(
				{ route: 'projects.keys.trash', routeParams: { slug: project.slug, id: keyItem.id } },
				{
					method: 'delete',
					preserveScroll: true,
					onSuccess: () => setOpen(false),
					onFinish: () => setPending(false),
				},
			);
		};

		return (
			<AlertDialog open={open} onOpenChange={setOpen}>
				<AlertDialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
					<Trash2Icon className="pointer-events-none" />
					<span className="sr-only">Move {keyItem.keyName} to trash</span>
				</AlertDialogTrigger>

				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Move &quot;{keyItem.keyName}&quot; to trash?</AlertDialogTitle>
						<AlertDialogDescription>You can restore it later from the Trashed tab.</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
						<AlertDialogAction variant="destructive" disabled={pending} onClick={handleTrash}>
							Move to trash
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		);
	}

	if (state !== 'active' && canRestore) {
		const handleRestore = () => {
			setPending(true);

			router.visit(
				{ route: 'projects.keys.restore', routeParams: { slug: project.slug, id: keyItem.id } },
				{ method: 'post', preserveScroll: true, onFinish: () => setPending(false) },
			);
		};

		return (
			<Button variant="outline" size="sm" onClick={handleRestore} disabled={pending}>
				Restore
			</Button>
		);
	}

	return null;
}
