import { Form } from '@adonisjs/inertia/react';
import { Modal } from 'adonis-inertia-modal/react';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import type { Data } from '#generated/data';

import { TranslationReviewActions } from '~/components/translation-review-actions';
import { Button } from '~/components/ui/button';
import { Checkbox } from '~/components/ui/checkbox';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Textarea } from '~/components/ui/textarea';
import { TooltipProvider } from '~/components/ui/tooltip';
import { findLanguage, formatLanguageLabel } from '~/lib/languages';
import type { FormErrors, InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	translation: Data.SourceItems.Translation | null;
	languageCode: string;
	languages?: string;
	readOnly: boolean;
	sourceMode: boolean;
	canEdit: boolean;
	canReview: boolean;
	canApprove: boolean;
}>;

export default function TranslationEdit({
	project,
	keyItem,
	translation,
	languageCode,
	languages,
	readOnly,
	sourceMode,
	canEdit,
	canReview,
	canApprove,
}: PageProps) {
	const text = translation?.text ?? '';
	const [draftText, setDraftText] = useState(text);

	const language = findLanguage(languageCode);
	const languageLabel = language ? formatLanguageLabel(language) : languageCode;
	const disabled = readOnly || !canEdit;
	const fieldLabel = sourceMode ? 'Source text' : 'Translation';
	const canReviewActions = !sourceMode && !readOnly && Boolean(translation?.text);
	const exceedsCharacterLimit =
		!sourceMode && keyItem.characterLimit !== null && draftText.length > keyItem.characterLimit;
	const translationState = translation?.state ?? 'untranslated';

	return (
		<Modal
			closeButton={false}
			closeOnClickOutside={false}
			panelClasses="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto overscroll-contain"
		>
			{({ close }) => (
				<TooltipProvider>
					<div className="flex flex-col gap-6">
						<div className="flex items-center gap-2">
							<div>
								<h2 className="font-heading leading-none font-medium">
									{sourceMode ? 'Edit source text' : `Translate ${keyItem.keyName}`}
								</h2>
								<p className="text-muted-foreground mt-2 text-sm">{languageLabel}</p>
							</div>
						</div>

						<div className="bg-muted rounded-md p-4 text-sm">
							<div className="text-muted-foreground mb-1 text-xs font-medium uppercase">Source text</div>
							<div>{keyItem.sourceText}</div>
						</div>

						{disabled ? (
							<div className="flex flex-col gap-2">
								<label className="text-sm font-medium" htmlFor="translation">
									{fieldLabel}
								</label>
								<Textarea id="translation" value={text} disabled className="max-h-[40dvh] overflow-y-auto" />
								<p className="text-muted-foreground text-sm">
									{readOnly
										? `This key is ${keyItem.lifecycleState} and read-only.`
										: canReview || canApprove
											? 'You can review this translation but do not have permission to edit it.'
											: 'You do not have permission to edit this language.'}
								</p>
							</div>
						) : (
							<Form
								key={`${translation?.id ?? 'new'}-${translation?.versionNumber ?? 0}`}
								route="projects.keys.translations.update"
								routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
								qs={languages ? { languages } : undefined}
								onSuccess={() => close()}
							>
								{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
									<FieldGroup>
										<Field data-invalid={errors.text ? true : undefined}>
											<FieldLabel htmlFor="translation">{fieldLabel}</FieldLabel>
											<Textarea
												id="translation"
												name="text"
												defaultValue={text}
												onChange={(event) => setDraftText(event.currentTarget.value)}
												className="max-h-[40dvh] overflow-y-auto"
												aria-invalid={errors.text ? true : undefined}
											/>

											{errors.text && <FieldError>{errors.text}</FieldError>}
										</Field>

										{sourceMode && (
											<Field orientation="horizontal">
												<Checkbox id="minorChange" name="minorChange" />
												<FieldLabel htmlFor="minorChange" className="font-normal">
													Minor change (don&apos;t mark reviewed translations as outdated)
												</FieldLabel>
											</Field>
										)}

										<div className="flex items-center justify-between gap-3">
											<p
												className={exceedsCharacterLimit ? 'text-destructive text-xs' : 'text-muted-foreground text-xs'}
											>
												{sourceMode
													? 'Update the source text used by all translations.'
													: exceedsCharacterLimit
														? `This translation is ${draftText.length - (keyItem.characterLimit ?? 0)} characters over the limit.`
														: 'Leave blank to mark this translation as untranslated.'}
												{!sourceMode &&
													keyItem.characterLimit !== null &&
													` Maximum ${keyItem.characterLimit} characters.`}
											</p>

											<Button type="submit" disabled={processing}>
												{sourceMode ? 'Save source text' : 'Save translation'}
											</Button>
										</div>
									</FieldGroup>
								)}
							</Form>
						)}

						{canReviewActions && (
							<TranslationReviewActions
								project={project}
								keyItem={keyItem}
								languageCode={languageCode}
								languages={languages}
								onSuccess={close}
								translationState={translationState}
								canReview={canReview}
								canApprove={canApprove}
							/>
						)}

						<Button type="button" variant="ghost" size="icon-sm" className="absolute top-4 right-4" onClick={close}>
							<XIcon />
							<span className="sr-only">Close</span>
						</Button>
					</div>
				</TooltipProvider>
			)}
		</Modal>
	);
}
