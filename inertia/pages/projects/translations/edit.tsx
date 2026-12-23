import { Form } from '@adonisjs/inertia/react';
import type { Page } from '@inertiajs/core';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { cn } from 'cn';
import { useId, useState } from 'react';

import type { Data } from '#generated/data';
import type { EditorVersion } from '#source_items/lib/editor_version';
import type { TranslationFilters } from '#source_items/validators/translations';

import { DiscussionPanel } from '~/components/source-items/discussion-panel';
import { EditorTabs } from '~/components/source-items/editor-tabs';
import { EditorVersionFields } from '~/components/source-items/editor-version-fields';
import { HistoryPanel } from '~/components/source-items/history-panel';
import { KeyNamespace } from '~/components/source-items/key-namespace';
import { TranslationReviewActions } from '~/components/source-items/translation-review-actions';
import { Badge } from '~/components/ui/badge';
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
import { languageChoice, formatLanguageLabel, formatCompactLanguageLabel } from '~/lib/languages';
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

function editorSaveLabel(isSourceMode: boolean, canConfirmUnchanged: boolean) {
	if (isSourceMode) return 'Save source text';

	return canConfirmUnchanged ? 'Confirm unchanged translation' : 'Save translation';
}

function editorConflictMessage(conflict: string | null, version: EditorVersion, editorVersion: EditorVersion) {
	const hasNewValues =
		version.expectedDefaultLanguage !== editorVersion.expectedDefaultLanguage ||
		version.expectedValue !== editorVersion.expectedValue ||
		version.expectedSource !== editorVersion.expectedSource;

	return (
		conflict ?? (hasNewValues ? 'The saved values changed. Load the latest values before submitting again.' : null)
	);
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
	const formId = useId();

	const [activeTab, setActiveTab] = useState(showComments && isLanguageEnabled ? 'comments' : 'editor');
	const [draft, setDraft] = useState<string | null>(null);
	const [previousDraft, setPreviousDraft] = useState<string | null>(null);
	const [openedVersion] = useState(editorVersion);
	const [loadedLatest, setLoadedLatest] = useState(false);
	const [pending, setPending] = useState(false);
	const [conflict, setConflict] = useState<string | null>(null);

	const handleResult = (page: Page) => {
		if (page.flash.error) {
			setConflict(page.flash.error);
			setActiveTab('editor');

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

	const text = translation?.text ?? '';
	const version = loadedLatest ? editorVersion : openedVersion;
	const isSourceMode = languageCode === version.expectedDefaultLanguage;
	const initialDraftText = isSourceMode ? text : text.replaceAll(/\r\n?/g, '\n');
	const isDirty = draft !== null && draft !== initialDraftText;
	const draftText = isDirty ? draft : text;
	const canConfirmUnchanged = canConfirmTranslation(translation, isSourceMode, isDirty);
	const routeParams = { projectId: project.id, id: keyItem.id, language: languageCode };
	const conflictMessage = editorConflictMessage(conflict, version, editorVersion);
	const selectedTab = isLanguageEnabled ? activeTab : 'editor';
	const language = languageChoice(languageCode);
	const languageLabel = formatLanguageLabel(language);
	const disabled = readOnly || !canEdit;
	const fieldLabel = isSourceMode ? 'Source text' : 'Translation';
	const saveDisabled = pending || Boolean(conflictMessage);
	const reviewDisabled = isDirty || saveDisabled;
	const stateLabel = translationStateLabel(translation?.state ?? 'untranslated');
	const saveLabel = editorSaveLabel(isSourceMode, canConfirmUnchanged);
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
					<DialogContent
						className={cn(
							'flex h-[min(36rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl',
							!isSourceMode && 'lg:max-w-4xl',
						)}
					>
						<TooltipProvider>
							<DialogHeader className="shrink-0 gap-1 px-4 pt-4 pr-12 sm:px-6 sm:pr-14">
								<DialogTitle className="text-base sm:text-lg">
									{isSourceMode ? 'Edit source text' : `Translate ${keyItem.keyName}`}
								</DialogTitle>

								{isSourceMode && <p className="text-sm font-medium wrap-anywhere">{keyItem.keyName}</p>}

								<KeyNamespace namespace={keyItem.namespace} />

								<DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
									<span>{languageLabel}</span>

									{!isSourceMode && <Badge variant="outline">{stateLabel}</Badge>}
								</DialogDescription>
							</DialogHeader>

							<EditorTabs
								activeTab={selectedTab}
								onTabChange={setActiveTab}
								showActivity={isLanguageEnabled}
								comments={
									<DiscussionPanel
										key={keyItem.id + '/' + languageCode}
										projectId={project.id}
										itemId={keyItem.id}
										languageCode={languageCode}
										filters={filters}
									/>
								}
								history={
									<HistoryPanel
										key={keyItem.id + '/' + languageCode + '/' + version.expectedValue}
										projectId={project.id}
										itemId={keyItem.id}
										language={languageCode}
										filters={filters}
										version={version}
										canEdit={!disabled}
										disabled={reviewDisabled}
										onStart={() => setPending(true)}
										onFinish={() => setPending(false)}
										onSuccess={handleResult}
									/>
								}
							>
								<div className={cn('grid min-w-0 items-start gap-5', !isSourceMode && 'sm:grid-cols-2')}>
									{conflictMessage && (
										<div className="bg-muted flex flex-col items-start gap-3 rounded-md p-4 text-sm sm:col-span-full">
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
										<div className="bg-muted flex flex-col gap-2 rounded-md p-4 text-sm sm:col-span-full">
											<p>Latest saved state: {stateLabel}</p>

											{previousDraft !== null && (
												<>
													<label htmlFor="previous-draft">Previous draft</label>
													<Textarea id="previous-draft" value={previousDraft} readOnly className="max-h-[40dvh]" />
												</>
											)}
										</div>
									)}

									{!isSourceMode && (
										<div className="flex min-w-0 flex-col gap-2 self-start text-sm">
											<h2
												id="source-text-label"
												className="flex flex-wrap items-baseline justify-between gap-1 text-sm font-medium"
											>
												Source text
												<span className="text-muted-foreground text-xs font-normal">
													{formatCompactLanguageLabel(languageChoice(version.expectedDefaultLanguage))}
												</span>
											</h2>

											<Textarea
												aria-labelledby="source-text-label"
												lang={version.expectedDefaultLanguage}
												dir="auto"
												value={keyItem.sourceText}
												readOnly
												className="bg-muted/50 max-h-[40dvh] min-h-40 overflow-y-auto lg:min-h-[min(16rem,40dvh)]"
											/>
										</div>
									)}

									{disabled ? (
										<div className="flex min-w-0 flex-col gap-2">
											<label className="text-sm font-medium" htmlFor="translation">
												{fieldLabel}
											</label>

											<Textarea
												id="translation"
												aria-describedby="translation-permission"
												lang={languageCode}
												dir="auto"
												value={draftText}
												readOnly
												className="max-h-[40dvh] min-h-40 overflow-y-auto lg:min-h-[min(16rem,40dvh)]"
											/>

											<p id="translation-permission" className="text-muted-foreground text-sm">
												{isLanguageEnabled ? readOnlyMessage : 'This language is no longer enabled for this project.'}
											</p>
										</div>
									) : (
										<Form
											id={formId}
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
											onError={() => setActiveTab('editor')}
										>
											{({ errors }: { errors: FormErrors }) => (
												<FieldGroup className="gap-4">
													<EditorVersionFields version={version} />

													<input type="hidden" name="confirmUnchanged" value={String(canConfirmUnchanged)} />

													<Field data-invalid={errors.text ? true : undefined}>
														<FieldLabel htmlFor="translation">{fieldLabel}</FieldLabel>
														<Textarea
															id="translation"
															lang={languageCode}
															dir="auto"
															name="text"
															value={draftText}
															onChange={(event) => setDraft(event.currentTarget.value)}
															className="max-h-[40dvh] min-h-40 overflow-y-auto lg:min-h-[min(16rem,40dvh)]"
															aria-invalid={errors.text ? true : undefined}
															aria-describedby={
																cn(
																	errors.text && 'translation-error',
																	!isSourceMode && keyItem.characterLimit !== null && 'translation-limit',
																) || undefined
															}
														/>

														{errors.text && <FieldError id="translation-error">{errors.text}</FieldError>}
													</Field>

													{isSourceMode && (
														<Field orientation="horizontal">
															<Checkbox id="minorChange" name="minorChange" />
															<FieldLabel htmlFor="minorChange" className="font-normal">
																Minor change (don&apos;t mark reviewed translations as outdated)
															</FieldLabel>
														</Field>
													)}

													{!isSourceMode && keyItem.characterLimit !== null && (
														<p
															id="translation-limit"
															className={cn(
																'text-xs',
																isCharacterLimitExceeded ? 'text-destructive' : 'text-muted-foreground',
															)}
														>
															{isCharacterLimitExceeded &&
																`This translation is ${draftText.length - keyItem.characterLimit} characters over the limit. `}
															{draftText.length} / {keyItem.characterLimit} characters.
														</p>
													)}
												</FieldGroup>
											)}
										</Form>
									)}

									{canReviewActions && (
										<div className={cn('min-w-0', !isSourceMode && 'sm:col-span-2')}>
											<TranslationReviewActions
												routeParams={routeParams}
												version={version}
												filters={filters}
												decisions={reviewDecisions}
												disabled={reviewDisabled}
												onStart={() => setPending(true)}
												onFinish={() => setPending(false)}
												onSuccess={handleResult}
											/>
										</div>
									)}
								</div>
							</EditorTabs>

							<DialogFooter className="shrink-0 flex-row flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
								<output className="text-muted-foreground mr-auto text-xs">{isDirty && 'Unsaved changes'}</output>

								<DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
									{disabled ? 'Close' : 'Cancel'}
								</DialogClose>

								{!disabled && selectedTab === 'editor' && (
									<Button type="submit" form={formId} disabled={saveDisabled}>
										{saveLabel}
									</Button>
								)}
							</DialogFooter>
						</TooltipProvider>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
