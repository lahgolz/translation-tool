import { Link } from '@adonisjs/inertia/react';
import { ModalLink } from 'adonis-inertia-modal/react';
import { Fragment } from 'react';

import type { Data } from '#generated/data';

import { urlFor } from '~/client';
import { FlagIcon } from '~/components/flag-icon';
import { KeyRowActions } from '~/components/key-row-actions';
import { TranslationStateIndicator } from '~/components/translation-state-indicator';
import { Badge } from '~/components/ui/badge';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from '~/components/ui/breadcrumb';
import { Button } from '~/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { TooltipProvider } from '~/components/ui/tooltip';
import { findLanguage } from '~/lib/languages';
import { cn } from 'cn';
import type { InertiaProps } from '~/types';

type KeyState = 'active' | 'archived' | 'trashed';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	languages: string[];
	keys: Data.SourceItems.KeyTranslations[];
	state: KeyState;
	breadcrumbs: { title: string; url: string; name?: string }[];
	canCreate: boolean;
	canTrash: boolean;
	canRestore: boolean;
	canEditSource: boolean;
	editableLanguageCodes: string[];
	reviewableLanguageCodes: string[];
	approvableLanguageCodes: string[];
}>;

const STATE_TABS: { value: KeyState; label: string }[] = [
	{ value: 'active', label: 'Active' },
	{ value: 'archived', label: 'Archived' },
	{ value: 'trashed', label: 'Trashed' },
];

const EMPTY_COPY: Record<KeyState, { title: string; description: string }> = {
	active: {
		title: 'No keys yet',
		description: 'Create your first key to start adding source content and translations.',
	},
	archived: {
		title: 'Nothing archived',
		description: 'Keys you archive will show up here.',
	},
	trashed: {
		title: 'Trash is empty',
		description: 'Keys you move to trash will show up here.',
	},
};

export default function TranslationsIndex({
	project,
	languages,
	keys,
	state,
	breadcrumbs,
	canCreate,
	canTrash,
	canRestore,
	canEditSource,
	editableLanguageCodes,
	reviewableLanguageCodes,
	approvableLanguageCodes,
}: PageProps) {
	const showActions = canTrash || canRestore;
	const languageQs = languages.join(',');

	return (
		<div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
			<Breadcrumb>
				<BreadcrumbList>
					{breadcrumbs.map((crumb, index) => (
						<Fragment key={crumb.url}>
							<BreadcrumbItem>
								{index === breadcrumbs.length - 1 ? (
									<BreadcrumbPage>{crumb.title}</BreadcrumbPage>
								) : (
									<BreadcrumbLink render={<Link href={crumb.url} />}>{crumb.title}</BreadcrumbLink>
								)}
							</BreadcrumbItem>
							{index < breadcrumbs.length - 1 && <BreadcrumbSeparator />}
						</Fragment>
					))}
				</BreadcrumbList>
			</Breadcrumb>

			<div className="flex flex-col items-center justify-between gap-3 sm:flex-row sm:gap-0">
				<div>
					<h1 className="font-heading text-2xl font-medium">Translations</h1>
					<p className="text-muted-foreground text-sm">Translation keys for {project.name}.</p>
				</div>

				{canCreate && (
					<ModalLink href={`/projects/${project.slug}/keys/create`} className="ml-auto" as={Button}>
						New key
					</ModalLink>
				)}
			</div>

			<div className="flex gap-2">
				{STATE_TABS.map((tab) => (
					<Button
						key={tab.value}
						variant={tab.value === state ? 'default' : 'outline'}
						size="sm"
						nativeButton={false}
						render={
							<Link
								href={urlFor(
									'projects.translations.index',
									{ slug: project.slug },
									{ qs: { state: tab.value, languages: languageQs } },
								)}
							/>
						}
					>
						{tab.label}
					</Button>
				))}
			</div>

			{keys.length === 0 ? (
				<Empty>
					<EmptyHeader>
						<EmptyTitle>{EMPTY_COPY[state].title}</EmptyTitle>
						<EmptyDescription>{EMPTY_COPY[state].description}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<TooltipProvider>
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead className="w-56">Key</TableHead>
								{languages.map((code) => {
									const language = findLanguage(code);

									return (
										<TableHead key={code}>
											<span className="flex items-center gap-1.5">
												{language && <FlagIcon countryCode={language.countryCode} variant="rectangle" />}
												{language ? language.name : code}
											</span>
										</TableHead>
									);
								})}
								{showActions && <TableHead className="text-right">Actions</TableHead>}
							</TableRow>
						</TableHeader>

						<TableBody>
							{keys.map((key) => (
								<TableRow key={key.id}>
									<TableCell className="p-0 align-top whitespace-normal">
										<ModalLink
											href={urlFor(
												'projects.keys.edit',
												{ slug: project.slug, id: key.id },
												{ qs: { languages: languageQs } },
											)}
											className="hover:bg-muted/50 flex h-full flex-col gap-1 p-2"
										>
											<span className="font-medium">{key.keyName}</span>

											{key.description && <span className="text-muted-foreground text-xs">{key.description}</span>}

											{key.tags.length > 0 && (
												<div className="flex flex-wrap gap-1">
													{key.tags.map((tag) => (
														<Badge key={tag} variant="outline">
															{tag}
														</Badge>
													))}
												</div>
											)}
										</ModalLink>
									</TableCell>

									{languages.map((code) => {
										const translation = key.translations.find((item) => item.languageCode === code);
										const canEdit =
											state === 'active' &&
											(code === project.defaultLanguage ? canEditSource : editableLanguageCodes.includes(code));
										const canReview =
											state === 'active' && code !== project.defaultLanguage && reviewableLanguageCodes.includes(code);
										const canApprove =
											state === 'active' && code !== project.defaultLanguage && approvableLanguageCodes.includes(code);
										const canOpen = canEdit || canReview || canApprove;
										const translationState = translation?.state;

										const content = <span>{translation?.text ?? '—'}</span>;

										return (
											<TableCell
												key={code}
												className="text-muted-foreground relative p-0 align-top break-words whitespace-normal"
											>
												{canOpen ? (
													<>
														<div aria-hidden="true" className={cn('p-2', translationState && 'pl-5')}>
															{content}
														</div>
														<ModalLink
															href={urlFor(
																'projects.keys.translations.edit',
																{
																	slug: project.slug,
																	id: key.id,
																	language: code,
																},
																{ qs: { languages: languageQs } },
															)}
															className={cn('hover:bg-muted/50 absolute inset-0 p-2', translationState && 'pl-5')}
														>
															{content}
														</ModalLink>
													</>
												) : (
													<div className={cn('p-2', translationState && 'pl-5')}>{content}</div>
												)}
												{translationState && (
													<TranslationStateIndicator
														state={translationState}
														className="absolute inset-y-0 z-10 h-auto"
													/>
												)}
											</TableCell>
										);

									})}

									{showActions && (
										<TableCell className="text-right align-top">
											<KeyRowActions
												project={project}
												keyItem={key}
												state={state}
												canTrash={canTrash}
												canRestore={canRestore}
											/>
										</TableCell>
									)}
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TooltipProvider>
			)}
		</div>
	);
}
