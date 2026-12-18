import { useRouter } from '@adonisjs/inertia/react';
import { StarIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import type { Data } from '#generated/data';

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

export function LanguageListItem({ project, code }: { project: Data.Projects.Project; code: string }) {
	const router = useRouter();

	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [defaultOpen, setDefaultOpen] = useState(false);
	const [settingDefault, setSettingDefault] = useState(false);

	const isDefault = code === project.defaultLanguage;
	const language = languageChoice(code);
	const label = formatLanguageLabel(language);

	const handleDelete = () => {
		setDeleting(true);

		router.visit(
			{ route: 'projects.languages.destroy', routeParams: { projectId: project.id, language: code } },
			{
				method: 'delete',
				preserveScroll: true,
				preserveState: true,
				onSuccess: (page) => {
					if (page.flash.success) {
						setDeleteOpen(false);
					}
				},
				onFinish: () => setDeleting(false),
			},
		);
	};

	const handleSetDefault = () => {
		setSettingDefault(true);

		router.visit(
			{ route: 'projects.languages.default', routeParams: { projectId: project.id, language: code } },
			{
				method: 'put',
				preserveScroll: true,
				preserveState: true,
				onSuccess: (page) => {
					if (page.flash.success) {
						setDefaultOpen(false);
					}
				},
				onFinish: () => setSettingDefault(false),
			},
		);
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
							<AlertDialog open={defaultOpen} onOpenChange={setDefaultOpen}>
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
										<AlertDialogCancel disabled={settingDefault}>Cancel</AlertDialogCancel>
										<AlertDialogAction disabled={settingDefault} onClick={handleSetDefault}>
											Change default language
										</AlertDialogAction>
									</AlertDialogFooter>
								</AlertDialogContent>
							</AlertDialog>

							<AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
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
										<AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
										<AlertDialogAction variant="destructive" disabled={deleting} onClick={handleDelete}>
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
