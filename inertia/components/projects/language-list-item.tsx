import { StarIcon, Trash2Icon } from 'lucide-react';

import type { Data } from '#generated/data';

import { urlFor } from '~/client';
import { FlagIcon } from '~/components/shared/flag-icon';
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
import { Card, CardAction, CardHeader, CardTitle } from '~/components/ui/card';
import { languageChoice, formatLanguageLabel } from '~/lib/languages';
import { useConfirmedWrite } from '~/lib/use-confirmed-write';

export function LanguageListItem({ project, code }: { project: Data.Projects.Project; code: string }) {
	const deletion = useConfirmedWrite();
	const defaultChange = useConfirmedWrite();
	const isDefault = code === project.defaultLanguage;
	const language = languageChoice(code);
	const label = formatLanguageLabel(language);

	const handleDelete = () => {
		void deletion.submit({
			href: urlFor('projects.languages.destroy', { projectId: project.id, language: code }),
			method: 'delete',
		});
	};

	const handleSetDefault = () => {
		void defaultChange.submit({
			href: urlFor('projects.languages.default', { projectId: project.id, language: code }),
			method: 'put',
		});
	};

	return (
		<Card size="sm">
			<CardHeader>
				<div className="flex items-center gap-3">
					{'countryCode' in language ? (
						<FlagIcon countryCode={language.countryCode} className="h-8 w-11 rounded-md" />
					) : (
						<div className="bg-muted h-8 w-11 rounded-md" />
					)}

					<CardTitle className="min-w-0">
						<span className="block truncate">{label}</span>
					</CardTitle>
				</div>

				<CardAction className="flex items-center gap-1">
					{isDefault ? (
						<span className="text-muted-foreground text-xs">Default</span>
					) : (
						<>
							<AlertDialog open={defaultChange.open} onOpenChange={defaultChange.onOpenChange}>
								<AlertDialogTrigger render={<Button variant="ghost" size="icon-xs" />}>
									<StarIcon className="pointer-events-none" />
									<span className="sr-only">Set {label} as default</span>
								</AlertDialogTrigger>

								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>Change the default language?</AlertDialogTitle>
										<AlertDialogDescription>
											{label} will become the source language. Keys with no text in that language will have an empty
											source. Existing translations and review states stay with their languages.
										</AlertDialogDescription>
									</AlertDialogHeader>

									<AlertDialogFooter>
										<AlertDialogCancel disabled={defaultChange.pending}>Cancel</AlertDialogCancel>
										<AlertDialogAction disabled={defaultChange.pending} onClick={handleSetDefault}>
											Change default language
										</AlertDialogAction>
									</AlertDialogFooter>
								</AlertDialogContent>
							</AlertDialog>

							<AlertDialog open={deletion.open} onOpenChange={deletion.onOpenChange}>
								<AlertDialogTrigger render={<Button variant="ghost" size="icon-xs" />}>
									<Trash2Icon className="pointer-events-none" />
									<span className="sr-only">Remove {label}</span>
								</AlertDialogTrigger>

								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>Remove {label}?</AlertDialogTitle>
										<AlertDialogDescription>
											This removes the language from the project. You can add it again later.
										</AlertDialogDescription>
									</AlertDialogHeader>

									<AlertDialogFooter>
										<AlertDialogCancel disabled={deletion.pending}>Cancel</AlertDialogCancel>
										<AlertDialogAction variant="destructive" disabled={deletion.pending} onClick={handleDelete}>
											Remove
										</AlertDialogAction>
									</AlertDialogFooter>
								</AlertDialogContent>
							</AlertDialog>
						</>
					)}
				</CardAction>
			</CardHeader>
		</Card>
	);
}
