import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { urlFor } from '~/client';
import { EditorMultiFilter } from '~/components/source-items/editor-multi-filter';
import { Button } from '~/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { formatCompactLanguageLabel, languageChoice } from '~/lib/languages';
import { EDITOR_WINDOW_PROPS } from '~/lib/source-items/editor-navigation';
import { namespaceLabel } from '~/lib/source-items/key-identity';
import { translationStateLabel, TRANSLATION_STATE_LABELS } from '~/lib/source-items/translation-state';

const SEARCH_DELAY_MS = 300;

export type EditorFilterOptions = { namespaces: string[]; tags: string[] };

function languageLabel(code: string) {
	return formatCompactLanguageLabel(languageChoice(code));
}

export function EditorFilters({
	project,
	languages,
	filters,
	options,
}: {
	project: Data.Projects.Project;
	languages: string[];
	filters: TranslationFilters;
	options: EditorFilterOptions;
}) {
	const availableLanguages = project.languages;

	const [draft, setDraft] = useState(filters);
	const [selectedLanguages, setSelectedLanguages] = useState(languages);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState(false);
	const current = useRef(filters);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const request = useRef(0);
	const inFlight = useRef(false);

	useEffect(() => {
		if (inFlight.current || timer.current) return;
		current.current = filters;
		setDraft(filters);
		setSelectedLanguages(languages);
	}, [filters, languages]);

	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);

	const tags = draft.tags?.split(',').filter(Boolean) ?? [];
	const namespaceChoices = [
		...new Set([...options.namespaces, ...(draft.namespace === undefined ? [] : [draft.namespace])]),
	];
	const tagChoices = [...new Set([...options.tags, ...tags])].map((tag) => ({ value: tag, label: tag }));

	const apply = (next: TranslationFilters, shouldDebounce = false) => {
		current.current = next;
		setDraft(next);
		setSelectedLanguages(next.languages?.split(',') ?? availableLanguages);
		if (timer.current) clearTimeout(timer.current);
		timer.current = null;
		if (shouldDebounce) {
			timer.current = setTimeout(() => {
				timer.current = null;
				apply(current.current);
			}, SEARCH_DELAY_MS);
			return;
		}
		setError(false);
		request.current += 1;
		const requestId = request.current;
		inFlight.current = true;

		router.get(
			urlFor('projects.translations.index', { projectId: project.id }, { qs: next }),
			{},
			{
				only: EDITOR_WINDOW_PROPS,
				reset: ['keys'],
				preserveState: true,
				onStart: () => setPending(true),
				onFinish: () => {
					if (request.current !== requestId) return;
					inFlight.current = false;
					setPending(false);
				},
				onError: () => setError(true),
				onHttpException: () => {
					setError(true);

					return false;
				},
				onNetworkError: () => {
					setError(true);

					return false;
				},
			},
		);
	};

	return (
		<div className="flex flex-col gap-3">
			<div>
				<FieldGroup className="flex flex-col items-end gap-3 sm:flex-row">
					<Field className="gap-1.5">
						<FieldLabel htmlFor="editor-search">Search</FieldLabel>
						<Input
							id="editor-search"
							type="search"
							placeholder="Search keys and translations..."
							value={draft.q ?? ''}
							maxLength={500}
							onChange={(event) => apply({ ...current.current, q: event.target.value || undefined }, true)}
						/>
					</Field>

					<Field className="gap-1.5 sm:w-48">
						<FieldLabel htmlFor="editor-languages">Languages</FieldLabel>
						<EditorMultiFilter
							id="editor-languages"
							label="Languages"
							choices={availableLanguages.map((code) => ({
								value: code,
								label: `${languageLabel(code)}${code === project.defaultLanguage ? ' (source)' : ''}`,
							}))}
							value={selectedLanguages}
							onChange={(value) => {
								if (value.length > 0)
									apply({
										...current.current,
										languages: value.length === availableLanguages.length ? undefined : value.join(','),
									});
							}}
							disabled={false}
							showCodes
						/>
					</Field>
					<Field className="gap-1.5 sm:w-40">
						<FieldLabel>Filters</FieldLabel>
						<Popover>
							<PopoverTrigger render={<Button type="button" variant="outline" disabled={false} />}>
								Filters
							</PopoverTrigger>
							<PopoverContent align="start">
								<FieldGroup>
									<Field className="gap-1.5">
										<FieldLabel htmlFor="editor-lifecycle">Key status</FieldLabel>
										<Select
											value={draft.state ?? 'active'}
											onValueChange={(value) =>
												apply({ ...current.current, state: value === 'active' ? undefined : (value ?? undefined) })
											}
											disabled={false}
										>
											<SelectTrigger id="editor-lifecycle" className="w-full">
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectGroup>
													<SelectItem value="active">Active</SelectItem>
													<SelectItem value="archived">Archived</SelectItem>
													<SelectItem value="trashed">Trashed</SelectItem>
												</SelectGroup>
											</SelectContent>
										</Select>
									</Field>
									<Field className="gap-1.5">
										<FieldLabel htmlFor="editor-translation-state">Translation state</FieldLabel>

										<Select
											value={draft.translationState ?? null}
											onValueChange={(value) => apply({ ...current.current, translationState: value ?? undefined })}
											disabled={false}
										>
											<SelectTrigger id="editor-translation-state" className="w-full">
												<SelectValue>
													{draft.translationState ? translationStateLabel(draft.translationState) : 'Any state'}
												</SelectValue>
											</SelectTrigger>

											<SelectContent>
												<SelectGroup>
													<SelectItem value={null}>Any state</SelectItem>
													{Object.keys(TRANSLATION_STATE_LABELS).map((state) => (
														<SelectItem key={state} value={state}>
															{translationStateLabel(state)}
														</SelectItem>
													))}
												</SelectGroup>
											</SelectContent>
										</Select>
									</Field>

									<Field className="gap-1.5">
										<FieldLabel htmlFor="editor-discussion">Discussions</FieldLabel>
										<Select
											value={draft.discussion ?? null}
											onValueChange={(value) => apply({ ...current.current, discussion: value ?? undefined })}
										>
											<SelectTrigger id="editor-discussion" className="w-full">
												<SelectValue />
											</SelectTrigger>

											<SelectContent>
												<SelectGroup>
													<SelectItem value={null}>Any discussion status</SelectItem>
													<SelectItem value="open">Open threads</SelectItem>
													<SelectItem value="any">Has discussions</SelectItem>
												</SelectGroup>
											</SelectContent>
										</Select>
									</Field>

									<Field className="gap-1.5">
										<FieldLabel htmlFor="editor-namespace">Namespace</FieldLabel>

										<Select
											value={draft.namespace ?? null}
											onValueChange={(value) => apply({ ...current.current, namespace: value ?? undefined })}
											disabled={false}
										>
											<SelectTrigger id="editor-namespace" className="w-full">
												<SelectValue>
													{draft.namespace === undefined ? 'Any namespace' : namespaceLabel(draft.namespace)}
												</SelectValue>
											</SelectTrigger>

											<SelectContent>
												<SelectGroup>
													<SelectItem value={null}>Any namespace</SelectItem>

													{namespaceChoices.map((namespace) => (
														<SelectItem key={namespace} value={namespace}>
															{namespaceLabel(namespace)}
														</SelectItem>
													))}
												</SelectGroup>
											</SelectContent>
										</Select>
									</Field>

									<Field className="gap-1.5">
										<FieldLabel htmlFor="editor-tags">Tags</FieldLabel>
										<EditorMultiFilter
											id="editor-tags"
											label="Tags"
											choices={tagChoices}
											value={tags}
											onChange={(value) => apply({ ...current.current, tags: value.join(',') || undefined })}
											disabled={false}
										/>
									</Field>
								</FieldGroup>
							</PopoverContent>
						</Popover>
					</Field>
				</FieldGroup>
			</div>

			{pending && <output className="text-muted-foreground text-sm">Searching...</output>}

			{error && (
				<p role="alert" className="text-destructive text-sm">
					Could not apply filters. Try again.
				</p>
			)}
		</div>
	);
}
