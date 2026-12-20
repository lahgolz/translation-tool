import { Form } from '@adonisjs/inertia/react';
import type { Page } from '@inertiajs/core';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { cn } from 'cn';
import { useState } from 'react';

import type { Data } from '#generated/data';
import type { EditorVersion } from '#source_items/lib/editor_version';
import type { TranslationFilters } from '#source_items/validators/translations';

import { DiscussionPanel } from '~/components/source-items/discussion-panel';
import { EditorVersionFields } from '~/components/source-items/editor-version-fields';
import { KeyNamespace } from '~/components/source-items/key-namespace';
import { TranslationReviewActions } from '~/components/source-items/translation-review-actions';
import { Button } from '~/components/ui/button';
import { Checkbox } from '~/components/ui/checkbox';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '~/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Textarea } from '~/components/ui/textarea';
import { TooltipProvider } from '~/components/ui/tooltip';
import { languageChoice, formatLanguageLabel } from '~/lib/languages';
import {
	closeEditorModal,
	EDITOR_MUTATION_OPTIONS,
	updateEditorWindow,
	type ReviewDecision,
} from '~/lib/source-items/editor-navigation';
import { translationStateLabel } from '~/lib/source-items/translation-state';
import type { FormErrors, InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	translation: Data.SourceItems.Translation | null;
	languageCode: string;
	filters: TranslationFilters;
	showComments: boolean;
	readOnly: boolean;
	isLanguageEnabled: boolean;
	canEdit: boolean;
	reviewDecisions: ReviewDecision[];
	editorVersion: EditorVersion;
}>;

function canConfirmTranslation(translation: PageProps['translation'], isSourceMode: boolean, isDirty: boolean) {
	return !isSourceMode && !isDirty && translation?.state === 'outdated' && translation.text.length > 0;
}

function targetSaveLabel(canConfirmUnchanged: boolean) {
	return canConfirmUnchanged ? 'Confirm unchanged translation' : 'Save translation';
}

export default function TranslationEdit({
	project,
	keyItem,
	translation,
	languageCode,
	filters,
	showComments,
	readOnly,
	isLanguageEnabled,
	canEdit,
	reviewDecisions,
	editorVersion,
}: PageProps) {
	const text = translation?.text ?? '';
	const [draft, setDraft] = useState<string | null>(null);
	const [previousDraft, setPreviousDraft] = useState<string | null>(null);
	const [openedVersion] = useState(editorVersion);
	const [loadedLatest, setLoadedLatest] = useState(false);
	const [pending, setPending] = useState(false);
	const [conflict, setConflict] = useState<string | null>(null);

	const version = loadedLatest ? editorVersion : openedVersion;
	const isSourceMode = languageCode === version.expectedDefaultLanguage;
	const initialDraftText = isSourceMode ? text : text.replaceAll(/\r\n?/g, '\n');
	const isDirty = draft !== null && draft !== initialDraftText;
	const draftText = isDirty ? draft : text;
	const canConfirmUnchanged = canConfirmTranslation(translation, isSourceMode, isDirty);
	const routeParams = { projectId: project.id, id: keyItem.id, language: languageCode };
	const hasNewValues =
		version.expectedDefaultLanguage !== editorVersion.expectedDefaultLanguage ||
		version.expectedValue !== editorVersion.expectedValue ||
		version.expectedSource !== editorVersion.expectedSource;
	const conflictMessage =
		conflict ?? (hasNewValues ? 'The saved values changed. Load the latest values before submitting again.' : null);

	const handleResult = (page: Page) => {
		if (page.flash.error) {
			setConflict(page.flash.error);

			return;
		}

		updateEditorWindow(page);
	};

	const handleReload = async (reload: () => Promise<void>) => {
		setPending(true);

		try {
			await reload();

			if (draft !== null) {
				setPreviousDraft(draft);
			}

			setDraft(null);
			setLoadedLatest(true);
			setConflict(null);
		} catch {
			setConflict('Could not load the latest values. Try again.');
		}

		setPending(false);
	};

	const language = languageChoice(languageCode);
	const languageLabel = formatLanguageLabel(language);
	const disabled = readOnly || !canEdit;
	const fieldLabel = isSourceMode ? 'Source text' : 'Translation';
	const canReviewActions = reviewDecisions.length > 0;
	const permissionMessage = canReviewActions
		? 'You can review but you do not have permission to edit it.'
		: 'You do not have permission to edit this language.';
	const readOnlyMessage = readOnly ? `This key is ${keyItem.lifecycleState} and read-only.` : permissionMessage;
	const isCharacterLimitExceeded =
		!isSourceMode && keyItem.characterLimit !== null && draftText.length > keyItem.characterLimit;

	return (
		<HeadlessModal>
			{({ reload }) => (
				<Dialog open onOpenChange={(open) => !open && !pending && closeEditorModal(project.id, filters)}>
					<DialogContent className={cn('sm:max-w-2xl', !isSourceMode && 'lg:max-w-4xl')}>
						<TooltipProvider>
							<div className={cn('grid min-w-0 gap-6', !isSourceMode && 'lg:grid-cols-2')}>
								<DialogHeader className={cn(!isSourceMode && 'lg:col-span-2')}>
									<DialogTitle>{isSourceMode ? 'Edit source text' : `Translate ${keyItem.keyName}`}</DialogTitle>
									<KeyNamespace namespace={keyItem.namespace} />
									<DialogDescription>{languageLabel}</DialogDescription>
								</DialogHeader>

								{conflictMessage && (
									<div className="bg-muted space-y-3 rounded-md p-4 text-sm lg:col-span-full">
										<p role="alert">{conflictMessage}</p>

										<Button
											type="button"
											variant="outline"
											disabled={pending}
											onClick={async () => {
												await handleReload(reload);
											}}
										>
											Load latest values
										</Button>
									</div>
								)}

								{loadedLatest && (
									<div className="bg-muted space-y-2 rounded-md p-4 text-sm lg:col-span-full">
										<p>Latest saved state: {translationStateLabel(translation?.state ?? 'untranslated')}</p>

										{previousDraft !== null && (
											<>
												<label htmlFor="previous-draft">Previous draft</label>
												<Textarea id="previous-draft" value={previousDraft} readOnly />
											</>
										)}
									</div>
								)}

								{!isSourceMode && (
									<div className="bg-muted flex min-w-0 flex-col gap-3 self-start rounded-md p-4 text-sm">
										<div className="text-muted-foreground mb-1 text-xs font-medium uppercase">Source text</div>
										<div className="max-h-[40dvh] overflow-y-auto wrap-anywhere whitespace-pre-wrap">
											{keyItem.sourceText}
										</div>
									</div>
								)}

								{disabled ? (
									<div className="flex min-w-0 flex-col gap-3">
										<label className="text-sm font-medium" htmlFor="translation">
											{fieldLabel}
										</label>

										<Textarea
											id="translation"
											value={draftText}
											readOnly
											className="max-h-[40dvh] min-h-40 overflow-y-auto"
										/>

										<p className="text-muted-foreground text-sm">
											{isLanguageEnabled ? readOnlyMessage : 'This language is no longer enabled for this project.'}
										</p>

										<DialogFooter>
											<DialogClose render={<Button type="button" variant="outline" />}>Close</DialogClose>
										</DialogFooter>
									</div>
								) : (
									<Form
										className="min-w-0"
										key={version.expectedValue}
										route="projects.keys.translations.update"
										routeParams={routeParams}
										qs={filters}
										options={EDITOR_MUTATION_OPTIONS}
										transform={(data) => (!isSourceMode && !isDirty ? { ...data, text } : data)}
										onStart={() => setPending(true)}
										onFinish={() => setPending(false)}
										onSuccess={handleResult}
									>
										{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
											<FieldGroup className="gap-6">
												<EditorVersionFields version={version} />

												<input type="hidden" name="confirmUnchanged" value={String(canConfirmUnchanged)} />

												<Field data-invalid={errors.text ? true : undefined}>
													<FieldLabel htmlFor="translation">{fieldLabel}</FieldLabel>
													<Textarea
														id="translation"
														name="text"
														value={draftText}
														onChange={(event) => setDraft(event.currentTarget.value)}
														className="max-h-[40dvh] min-h-40 overflow-y-auto"
														aria-invalid={errors.text ? true : undefined}
													/>

													{errors.text && <FieldError>{errors.text}</FieldError>}
												</Field>

												{isSourceMode && (
													<Field orientation="horizontal">
														<Checkbox id="minorChange" name="minorChange" />
														<FieldLabel htmlFor="minorChange" className="font-normal">
															Minor change (don&apos;t mark reviewed translations as outdated)
														</FieldLabel>
													</Field>
												)}

												<div className="flex flex-col gap-3">
													<p
														className={
															isCharacterLimitExceeded ? 'text-destructive text-xs' : 'text-muted-foreground text-xs'
														}
													>
														{!isSourceMode && isCharacterLimitExceeded
															? `This translation is ${draftText.length - (keyItem.characterLimit ?? 0)} characters over the limit.`
															: ''}
														{!isSourceMode &&
															keyItem.characterLimit !== null &&
															` Maximum ${keyItem.characterLimit} characters.`}
													</p>

													<DialogFooter>
														<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
															Cancel
														</DialogClose>

														<Button type="submit" disabled={processing || pending || Boolean(conflictMessage)}>
															{isSourceMode ? 'Save source text' : targetSaveLabel(canConfirmUnchanged)}
														</Button>
													</DialogFooter>
												</div>
											</FieldGroup>
										)}
									</Form>
								)}

								{canReviewActions && (
									<div className={cn('min-w-0', !isSourceMode && 'lg:col-span-2')}>
										<TranslationReviewActions
											routeParams={routeParams}
											version={version}
											filters={filters}
											decisions={reviewDecisions}
											disabled={isDirty || pending || Boolean(conflictMessage)}
											onStart={() => setPending(true)}
											onFinish={() => setPending(false)}
											onSuccess={handleResult}
										/>
									</div>
								)}

								<div className="lg:col-span-full">
									{isLanguageEnabled && (
										<DiscussionPanel
											key={keyItem.id + '/' + languageCode}
											projectId={project.id}
											itemId={keyItem.id}
											languageCode={languageCode}
											filters={filters}
											initiallyOpen={showComments}
										/>
									)}
								</div>
							</div>
						</TooltipProvider>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
