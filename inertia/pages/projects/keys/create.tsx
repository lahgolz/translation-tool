import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { useState } from 'react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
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

									<FieldGroup className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
										<Field data-invalid={errors.keyName ? true : undefined}>
											<FieldLabel htmlFor="keyName">Key name</FieldLabel>
											<Input id="keyName" name="keyName" aria-invalid={errors.keyName ? true : undefined} />

											{errors.keyName && <FieldError>{errors.keyName}</FieldError>}
										</Field>

										<Field data-invalid={errors.namespace ? true : undefined}>
											<FieldLabel htmlFor="namespace">Namespace</FieldLabel>
											<Input
												id="namespace"
												name="namespace"
												placeholder="Optional"
												aria-invalid={errors.namespace ? true : undefined}
											/>

											{errors.namespace && <FieldError>{errors.namespace}</FieldError>}
										</Field>

										<Field className="sm:col-span-2" data-invalid={errors.sourceText ? true : undefined}>
											<FieldLabel htmlFor="sourceText">Source text</FieldLabel>
											<FieldDescription>{formatLanguageLabel(languageChoice(openedDefaultLanguage))}</FieldDescription>
											<Textarea id="sourceText" name="sourceText" aria-invalid={errors.sourceText ? true : undefined} />

											{errors.sourceText && <FieldError>{errors.sourceText}</FieldError>}
										</Field>

										<Field className="sm:col-span-2" data-invalid={errors.description ? true : undefined}>
											<FieldLabel htmlFor="description">Description</FieldLabel>
											<Textarea
												id="description"
												name="description"
												placeholder="Optional"
												aria-invalid={errors.description ? true : undefined}
											/>

											{errors.description && <FieldError>{errors.description}</FieldError>}
										</Field>

										<Field data-invalid={errors.tags ? true : undefined}>
											<FieldLabel htmlFor="tags">Tags</FieldLabel>
											<Input
												id="tags"
												name="tags"
												placeholder="Comma-separated, optional"
												aria-invalid={errors.tags ? true : undefined}
											/>

											{errors.tags && <FieldError>{errors.tags}</FieldError>}
										</Field>

										<Field data-invalid={errors.characterLimit ? true : undefined}>
											<FieldLabel htmlFor="characterLimit">Character limit</FieldLabel>
											<Input
												id="characterLimit"
												name="characterLimit"
												type="number"
												min={1}
												placeholder="Optional"
												aria-invalid={errors.characterLimit ? true : undefined}
											/>

											{errors.characterLimit && <FieldError>{errors.characterLimit}</FieldError>}
										</Field>
									</FieldGroup>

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
