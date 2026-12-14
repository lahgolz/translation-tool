import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { useState } from 'react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { KeyFormFields } from '~/components/source-items/key-form-fields';
import { Button } from '~/components/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '~/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field';
import { Textarea } from '~/components/ui/textarea';
import { formatLanguageLabel, languageChoice } from '~/lib/languages';
import { closeEditorModal, EDITOR_MUTATION_OPTIONS, updateEditorWindow } from '~/lib/source-items/editor-navigation';
import type { FormErrors, InertiaProps } from '~/types';

type PageProps = InertiaProps<{ project: Data.Projects.Project; filters: TranslationFilters }>;

export default function KeysCreate({ project, filters }: PageProps) {
	const [openedDefaultLanguage] = useState(project.defaultLanguage);

	const hasSourceChanged = project.defaultLanguage !== openedDefaultLanguage;
	const sourceNotice = hasSourceChanged ? (
		<p className="text-muted-foreground text-sm">Reopen the editor to use the new default language.</p>
	) : null;

	return (
		<HeadlessModal>
			{() => (
				<Dialog open onOpenChange={(open) => !open && closeEditorModal(project.id, filters)}>
					<DialogContent className="sm:max-w-2xl">
						<Form
							route="projects.keys.store"
							routeParams={{ projectId: project.id }}
							qs={filters}
							options={EDITOR_MUTATION_OPTIONS}
							onSuccess={updateEditorWindow}
						>
							{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
								<div className="flex flex-col gap-6">
									<input type="hidden" name="expectedDefaultLanguage" value={openedDefaultLanguage} />

									<DialogHeader>
										<DialogTitle>New key</DialogTitle>
										<DialogDescription>Add a translation key to {project.name}.</DialogDescription>
									</DialogHeader>

									<KeyFormFields errors={errors}>
										<Field className="sm:col-span-2" data-invalid={errors.sourceText ? true : undefined}>
											<FieldLabel htmlFor="sourceText">Source text</FieldLabel>
											<FieldDescription>{formatLanguageLabel(languageChoice(openedDefaultLanguage))}</FieldDescription>
											<Textarea id="sourceText" name="sourceText" aria-invalid={errors.sourceText ? true : undefined} />

											{errors.sourceText && <FieldError>{errors.sourceText}</FieldError>}
										</Field>
									</KeyFormFields>

									{sourceNotice}

									<DialogFooter>
										<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
											Cancel
										</DialogClose>

										<Button type="submit" disabled={processing || hasSourceChanged}>
											Create key
										</Button>
									</DialogFooter>
								</div>
							)}
						</Form>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
