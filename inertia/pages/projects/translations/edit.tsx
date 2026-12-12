import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { cn } from 'cn';
import { useState } from 'react';

import type { Data } from '#generated/data';
import type { ReviewDecision } from '#source_items/translation_review';
import type { TranslationFilters } from '#source_items/validators/translations';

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
import { findLanguage, formatLanguageLabel } from '~/lib/languages';
import { closeEditorModal, EDITOR_MUTATION_OPTIONS, updateEditorWindow } from '~/lib/source-items/editor-navigation';
import type { FormErrors, InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	translation: Data.SourceItems.Translation | null;
	languageCode: string;
	filters: TranslationFilters;
	readOnly: boolean;
	canEdit: boolean;
	reviewDecisions: ReviewDecision[];
}>;

export default function TranslationEdit({
	project,
	keyItem,
	translation,
	languageCode,
	filters,
	readOnly,
	canEdit,
	reviewDecisions,
}: PageProps) {
	const text = translation?.text ?? '';
	const [draftText, setDraftText] = useState(text);
	const [openedDefaultLanguage] = useState(project.defaultLanguage);

	const isSourceMode = languageCode === openedDefaultLanguage;
	const hasSourceChanged = project.defaultLanguage !== openedDefaultLanguage;
	const language = findLanguage(languageCode);
	const languageLabel = language ? formatLanguageLabel(language) : languageCode;
	const disabled = hasSourceChanged || readOnly || !canEdit;
	const fieldLabel = isSourceMode ? 'Source text' : 'Translation';
	const canReviewActions = !hasSourceChanged && reviewDecisions.length > 0;
	const permissionMessage = canReviewActions
		? 'You can review but you do not have permission to edit it.'
		: 'You do not have permission to edit this language.';
	const readOnlyMessage = readOnly ? `This key is ${keyItem.lifecycleState} and read-only.` : permissionMessage;
	const isCharacterLimitExceeded =
		!isSourceMode && keyItem.characterLimit !== null && draftText.length > keyItem.characterLimit;

	return (
		<HeadlessModal>
			{() => (
				<Dialog open onOpenChange={(open) => !open && closeEditorModal(project.id, filters)}>
					<DialogContent className={cn('sm:max-w-2xl', !isSourceMode && 'lg:max-w-4xl')}>
						<TooltipProvider>
							<div className={cn('grid min-w-0 gap-6', !isSourceMode && 'lg:grid-cols-2')}>
								<DialogHeader className={cn(!isSourceMode && 'lg:col-span-2')}>
									<DialogTitle>{isSourceMode ? 'Edit source text' : `Translate ${keyItem.keyName}`}</DialogTitle>
									<DialogDescription>{languageLabel}</DialogDescription>
								</DialogHeader>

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
											{hasSourceChanged ? 'Reopen the editor to use the new default language.' : readOnlyMessage}
										</p>

										<DialogFooter>
											<DialogClose render={<Button type="button" variant="outline" />}>Close</DialogClose>
										</DialogFooter>
									</div>
								) : (
									<Form
										className="min-w-0"
										key={`${translation?.id ?? 'new'}-${translation?.versionNumber ?? 0}`}
										route="projects.keys.translations.update"
										routeParams={{ projectId: project.id, id: keyItem.id, language: languageCode }}
										qs={filters}
										options={EDITOR_MUTATION_OPTIONS}
										onSuccess={updateEditorWindow}
									>
										{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
											<FieldGroup className="gap-6">
												<input type="hidden" name="expectedDefaultLanguage" value={openedDefaultLanguage} />

												<Field data-invalid={errors.text ? true : undefined}>
													<FieldLabel htmlFor="translation">{fieldLabel}</FieldLabel>
													<Textarea
														id="translation"
														name="text"
														value={draftText}
														onChange={(event) => setDraftText(event.currentTarget.value)}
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

														<Button type="submit" disabled={processing}>
															{isSourceMode ? 'Save source text' : 'Save translation'}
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
											project={project}
											keyItem={keyItem}
											languageCode={languageCode}
											expectedDefaultLanguage={openedDefaultLanguage}
											filters={filters}
											decisions={reviewDecisions}
										/>
									</div>
								)}
							</div>
						</TooltipProvider>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
