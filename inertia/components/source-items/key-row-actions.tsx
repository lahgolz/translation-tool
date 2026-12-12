import { useRouter } from '@adonisjs/inertia/react';
import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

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
import { EDITOR_MUTATION_OPTIONS, updateEditorWindow } from '~/lib/source-items/editor-navigation';

export function KeyRowActions({
	project,
	keyItem,
	action,
	filters,
}: {
	project: Data.Projects.Project;
	keyItem: Pick<Data.SourceItems.Key, 'id' | 'keyName'>;
	action: Data.SourceItems.KeyTranslations['action'];
	filters: TranslationFilters;
}) {
	const router = useRouter();

	const [open, setOpen] = useState(false);
	const [pending, setPending] = useState(false);

	switch (action) {
		case 'trash': {
			const handleTrash = () => {
				setPending(true);

				router.visit(
					{ route: 'projects.keys.trash', routeParams: { projectId: project.id, id: keyItem.id }, qs: filters },
					{
						method: 'delete',
						...EDITOR_MUTATION_OPTIONS,
						onSuccess: (page) => {
							if (!page.flash.success) {
								return;
							}

							updateEditorWindow(page);
							setOpen(false);
						},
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

		case 'restore': {
			const handleRestore = () => {
				setPending(true);

				router.visit(
					{ route: 'projects.keys.restore', routeParams: { projectId: project.id, id: keyItem.id }, qs: filters },
					{
						method: 'post',
						...EDITOR_MUTATION_OPTIONS,
						onSuccess: updateEditorWindow,
						onFinish: () => setPending(false),
					},
				);
			};

			return (
				<Button variant="outline" size="sm" onClick={handleRestore} disabled={pending}>
					Restore
				</Button>
			);
		}

		default: {
			return null;
		}
	}
}
