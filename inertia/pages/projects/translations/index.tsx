import { Link } from '@adonisjs/inertia/react';
import { InfiniteScroll, usePage } from '@inertiajs/react';
import { cn } from 'cn';
import { Fragment, useEffect, useState } from 'react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { urlFor } from '~/client';
import { FlagIcon } from '~/components/shared/flag-icon';
import { DiscussionLink } from '~/components/source-items/discussion-link';
import { EditorFilters, type EditorFilterOptions } from '~/components/source-items/editor-filters';
import { EditorNamespaceSection } from '~/components/source-items/editor-namespace-heading';
import { KeyRowActions } from '~/components/source-items/key-row-actions';
import { TranslationStateIndicator } from '~/components/source-items/translation-state-indicator';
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
import { formatCompactLanguageLabel, languageChoice } from '~/lib/languages';
import { reloadEditorWindow, type EditorWindow, type EditorChange } from '~/lib/source-items/editor-navigation';
import { qualifiedKeyName } from '~/lib/source-items/key-identity';
import type { InertiaProps } from '~/types';

type KeyState = 'active' | 'archived' | 'trashed';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	languages: string[];
	editorContext: string;
	keys: EditorWindow;
	editorChange?: EditorChange | null;
	filters: TranslationFilters;
	filterOptions: EditorFilterOptions;
	state: KeyState;
	breadcrumbs: { title: string; url: string; name?: string }[];
	canCreate: boolean;
}>;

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

function isIncompleteWindow(keys: EditorWindow) {
	return keys.data.length < keys.total && (!keys.nextPosition || keys.data.length === 0);
}

export default function TranslationsIndex({
	project,
	languages,
	editorContext,
	keys,
	editorChange,
	state,
	breadcrumbs,
	canCreate,
	filters,
	filterOptions,
}: PageProps) {
	const isModalOpen = !!usePage().props.modal;

	const [failedContext, setFailedContext] = useState<string | null>(null);

	const { data } = keys;
	const displayLanguages = languages.includes(project.defaultLanguage)
		? [project.defaultLanguage, ...languages.filter((code) => code !== project.defaultLanguage)]
		: languages;
	const incomingContext = editorChange?.context ?? keys.context;
	const requiresRefresh = incomingContext !== editorContext || isIncompleteWindow(keys);
	const hasRefreshFailed = requiresRefresh && failedContext === incomingContext;
	const refreshFilters = editorChange?.filters ?? filters;

	useEffect(() => {
		if (requiresRefresh && !isModalOpen && !hasRefreshFailed) {
			reloadEditorWindow(project.id, refreshFilters, () => setFailedContext(incomingContext));
		}
	}, [requiresRefresh, hasRefreshFailed, isModalOpen, project.id, refreshFilters, incomingContext]);

	const isFiltered = Object.keys(filters).some((filter) => filter !== 'state' && filter !== 'languages');
	const showActions = data.some((key) => key.actions.length > 0);
	const columnCount = languages.length + 1 + Number(showActions);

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
				</div>

				<div className="ml-auto flex gap-2">
					{canCreate && (
						<Button
							nativeButton={false}
							render={
								<Link
									href={urlFor('projects.keys.create', { projectId: project.id }, { qs: filters })}
									only={['modal']}
									preserveState
									preserveScroll
								/>
							}
						>
							New key
						</Button>
					)}
				</div>
			</div>

			<EditorFilters project={project} languages={languages} filters={filters} options={filterOptions} />

			<div className="flex flex-wrap items-center gap-2">
				<output className="text-muted-foreground ml-auto text-sm" aria-live="polite">
					{keys.total} key{keys.total == 1 ? '' : 's'}
				</output>
			</div>

			{hasRefreshFailed && (
				<div className="bg-muted flex flex-wrap items-center justify-between gap-3 rounded-md p-3 text-sm">
					<p role="alert">Could not refresh the results. Loading more keys is paused.</p>

					<Button type="button" variant="outline" size="sm" onClick={() => setFailedContext(null)}>
						Retry refresh
					</Button>
				</div>
			)}

			{requiresRefresh && !hasRefreshFailed && (
				<output className="text-muted-foreground text-sm">Refreshing results...</output>
			)}

			{data.length === 0 ? (
				<Empty>
					<EmptyHeader>
						<EmptyTitle>{isFiltered ? 'No results match these filters' : EMPTY_COPY[state].title}</EmptyTitle>
						<EmptyDescription>
							{isFiltered ? 'Remove a filter or search another term.' : EMPTY_COPY[state].description}
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<TooltipProvider>
					<InfiniteScroll
						data="keys"
						buffer={160}
						preserveUrl
						onlyNext
						manual={isModalOpen || requiresRefresh}
						params={{ data: { editorContext } }}
						key={editorContext}
						loading={<output className="text-muted-foreground block py-2 text-sm">Loading more keys...</output>}
					>
						<Table containerClassName="overflow-visible">
							<TableHeader>
								<TableRow>
									<TableHead className="w-56">Key</TableHead>

									{displayLanguages.map((code) => {
										const language = languageChoice(code);

										return (
											<TableHead key={code}>
												<span className="flex items-center gap-1.5">
													{'countryCode' in language && (
														<FlagIcon countryCode={language.countryCode} variant="rectangle" />
													)}
													{formatCompactLanguageLabel(language)}
												</span>
											</TableHead>
										);
									})}

									{showActions && <TableHead className="text-right">Actions</TableHead>}
								</TableRow>
							</TableHeader>

							{[...Map.groupBy(data, (key) => key.namespace)].map(([namespace, namespaceKeys]) => {
								const rows = namespaceKeys.map((key) => (
									<TableRow key={key.id} id={`editor-row-${key.id}`} data-editor-row data-namespace={key.namespace}>
										<TableCell
											className="relative p-0 align-top whitespace-normal"
											aria-labelledby={'editor-key-link-' + key.id}
										>
											<Link
												only={['modal']}
												preserveState
												preserveScroll
												id={'editor-key-link-' + key.id}
												href={urlFor('projects.keys.edit', { projectId: project.id, id: key.id }, { qs: filters })}
												className={cn('hover:bg-muted/50 flex h-full flex-col gap-1 p-2', 'pr-2')}
											>
												<span className="font-medium wrap-anywhere">{key.keyName}</span>

												{key.namespace && <span className="sr-only">Namespace: {key.namespace}</span>}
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
											</Link>
										</TableCell>

										{displayLanguages.map((code) => {
											const translation = key.cells[code] ?? {
												text: '',
												state: null,
												openThreadCount: 0,
												canEdit: false,
												reviewDecisions: [],
											};
											const canOpen = translation.canEdit || translation.reviewDecisions.length > 0;
											const translationState = translation.state ?? 'untranslated';
											const content = <span>{translation.text}</span>;
											const editLabel = `Edit ${qualifiedKeyName(key)} in ${formatCompactLanguageLabel(languageChoice(code))}`;

											return (
												<TableCell
													key={code}
													className="group text-muted-foreground relative p-0 align-top wrap-break-word whitespace-normal"
												>
													{canOpen ? (
														<>
															<div
																aria-hidden="true"
																className={cn(
																	'p-2',
																	translationState && 'pl-5',
																	translation.openThreadCount > 0 ? 'pr-14' : 'pr-8',
																)}
															>
																{content}
															</div>

															<Link
																only={['modal']}
																preserveState
																preserveScroll
																href={urlFor(
																	'projects.keys.translations.edit',
																	{
																		projectId: project.id,
																		id: key.id,
																		language: code,
																	},
																	{ qs: filters },
																)}
																aria-label={translation.text ? undefined : editLabel}
																aria-description={translation.text ? editLabel : undefined}
																className={cn(
																	'hover:bg-muted/50 absolute inset-0 p-2',
																	translationState && 'pl-5',
																	translation.openThreadCount > 0 ? 'pr-14' : 'pr-8',
																)}
															>
																{content}
															</Link>
														</>
													) : (
														<div
															className={cn(
																'p-2',
																translationState && 'pl-5',
																translation.openThreadCount > 0 ? 'pr-14' : 'pr-8',
															)}
														>
															{content}
														</div>
													)}

													<DiscussionLink
														href={urlFor(
															'projects.keys.translations.edit',
															{ projectId: project.id, id: key.id, language: code },
															{ qs: { ...filters, comments: '1' } },
														)}
														count={translation.openThreadCount}
														label={`Comments for ${qualifiedKeyName(key)} in ${formatCompactLanguageLabel(languageChoice(code))}`}
													/>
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
												<KeyRowActions project={project} keyItem={key} actions={key.actions} filters={filters} />
											</TableCell>
										)}
									</TableRow>
								));

								if (!namespace) {
									return <TableBody key={namespace}>{rows}</TableBody>;
								}

								return (
									<EditorNamespaceSection key={namespace} namespace={namespace} columns={columnCount}>
										{rows}
									</EditorNamespaceSection>
								);
							})}
						</Table>
					</InfiniteScroll>
				</TooltipProvider>
			)}
		</div>
	);
}
