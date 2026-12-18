import { useRouter } from '@adonisjs/inertia/react';
import { EllipsisIcon } from 'lucide-react';
import { useId, useState } from 'react';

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
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { Field, FieldError, FieldLabel } from '~/components/ui/field';
import { Textarea } from '~/components/ui/textarea';
import { EDITOR_MUTATION_OPTIONS, updateEditorWindow } from '~/lib/source-items/editor-navigation';
import { qualifiedKeyName } from '~/lib/source-items/key-identity';

type Action = Data.SourceItems.KeyTranslations['actions'][number];

const MIN_ARCHIVE_REASON_LENGTH = 3;

const ROUTES = {
	archive: 'projects.keys.archive',
	trash: 'projects.keys.trash',
	restore: 'projects.keys.restore',
} as const;

type KeyRowActionsProps = {
	project: Data.Projects.Project;
	keyItem: Pick<Data.SourceItems.KeyTranslations, 'id' | 'keyName' | 'namespace'>;
	actions: Action[];
	filters: TranslationFilters;
};

export function KeyRowActions({ project, keyItem, actions, filters }: KeyRowActionsProps) {
	const router = useRouter();
	const reasonId = useId();

	const [selected, setSelected] = useState<'archive' | 'trash' | null>(null);
	const [reason, setReason] = useState('');
	const [error, setError] = useState<string>();
	const [pending, setPending] = useState(false);

	const open = (action: 'archive' | 'trash') => {
		setReason('');
		setError(undefined);
		setSelected(action);
	};

	const submit = (action: Action) => {
		setPending(true);
		setError(undefined);

		router.visit(
			{ route: ROUTES[action], routeParams: { projectId: project.id, id: keyItem.id }, qs: filters },
			{
				method: action === 'trash' ? 'delete' : 'post',
				...(action === 'archive' && { data: { reason } }),
				...EDITOR_MUTATION_OPTIONS,
				onSuccess: (page) => {
					if (page.flash.error) {
						setError(page.flash.error);

						return;
					}

					updateEditorWindow(page);
					setSelected(null);
				},
				onError: (errors) => setError(Object.values(errors)[0] || 'Could not change the key. Try again.'),
				onFinish: () => setPending(false),
			},
		);
	};

	if (actions.includes('restore')) {
		return (
			<Button variant="outline" size="sm" onClick={() => submit('restore')} disabled={pending}>
				Restore
			</Button>
		);
	}

	if (actions.length === 0) {
		return null;
	}

	const keyLabel = qualifiedKeyName(keyItem);
	const isArchiving = selected === 'archive';

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${keyLabel}`} />}>
					<EllipsisIcon aria-hidden="true" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{actions.includes('archive') && <DropdownMenuItem onClick={() => open('archive')}>Archive</DropdownMenuItem>}
					{actions.includes('trash') && (
						<DropdownMenuItem variant="destructive" onClick={() => open('trash')}>
							Move to trash
						</DropdownMenuItem>
					)}
				</DropdownMenuContent>
			</DropdownMenu>

			<AlertDialog open={selected !== null} onOpenChange={(isOpen) => !isOpen && !pending && setSelected(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{isArchiving ? `Archive “${keyLabel}”?` : `Move “${keyLabel}” to trash?`}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{isArchiving
								? 'Archived keys are excluded from exports. You can restore this key from the Archived tab.'
								: 'You can restore this key from the Trashed tab.'}
						</AlertDialogDescription>
					</AlertDialogHeader>

					{isArchiving && (
						<Field data-invalid={!!error}>
							<FieldLabel htmlFor={reasonId}>Archive reason</FieldLabel>
							<Textarea
								id={reasonId}
								value={reason}
								onChange={(event) => setReason(event.currentTarget.value)}
								maxLength={500}
								disabled={pending}
							/>
						</Field>
					)}

					{error && <FieldError>{error}</FieldError>}

					<AlertDialogFooter>
						<AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant={isArchiving ? 'default' : 'destructive'}
							disabled={pending || (isArchiving && reason.trim().length < MIN_ARCHIVE_REASON_LENGTH)}
							onClick={() => selected && submit(selected)}
						>
							{isArchiving ? 'Archive key' : 'Move to trash'}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
