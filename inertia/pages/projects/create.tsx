import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { useState } from 'react';

import { LanguageChoiceLabel } from '~/components/shared/language-choice-label';
import { LanguageMultiSelect } from '~/components/shared/language-multi-select';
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
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { formatLanguageLabel, LANGUAGE_GROUPS, type LanguageChoice } from '~/lib/languages';
import type { FormErrors } from '~/types';

export default function ProjectsCreate() {
	const [languages, setLanguages] = useState<LanguageChoice[]>([]);
	const [defaultLanguage, setDefaultLanguage] = useState<string | undefined>(undefined);

	const handleLanguagesChange = (next: LanguageChoice[]) => {
		setLanguages(next);
		setDefaultLanguage((current) =>
			current && next.some((language) => language.code === current) ? current : next[0]?.code,
		);
	};

	return (
		<HeadlessModal>
			{({ close }) => (
				<Dialog open onOpenChange={(open) => !open && close()}>
					<DialogContent className="sm:max-w-2xl">
						<Form
							route="projects.store"
							onSuccess={(page) => {
								if (page.flash.success) {
									close();
								}
							}}
						>
							{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
								<div className="flex flex-col gap-6">
									<DialogHeader>
										<DialogTitle>New project</DialogTitle>
										<DialogDescription>Set the project name and its languages.</DialogDescription>
									</DialogHeader>

									<FieldGroup className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
										<Field data-invalid={errors.name ? true : undefined}>
											<FieldLabel htmlFor="name">Name</FieldLabel>
											<Input id="name" name="name" aria-invalid={errors.name ? true : undefined} />

											{errors.name && <FieldError>{errors.name}</FieldError>}
										</Field>

										<Field data-invalid={errors.defaultLanguage ? true : undefined}>
											<FieldLabel htmlFor="defaultLanguage">Default language</FieldLabel>
											<Select
												name="defaultLanguage"
												disabled={languages.length === 0}
												value={languages.find((language) => language.code === defaultLanguage) ?? null}
												onValueChange={(language: LanguageChoice | null) => setDefaultLanguage(language?.code)}
												itemToStringLabel={(language: LanguageChoice) => formatLanguageLabel(language)}
												itemToStringValue={(language: LanguageChoice) => language.code}
											>
												<SelectTrigger id="defaultLanguage" aria-invalid={errors.defaultLanguage ? true : undefined}>
													<SelectValue placeholder="Select a default language" />
												</SelectTrigger>

												<SelectContent>
													<SelectGroup>
														{languages.map((language) => (
															<SelectItem key={language.code} value={language}>
																<LanguageChoiceLabel language={language} />
															</SelectItem>
														))}
													</SelectGroup>
												</SelectContent>
											</Select>

											{errors.defaultLanguage && <FieldError>{errors.defaultLanguage}</FieldError>}
										</Field>

										<LanguageMultiSelect
											className="sm:col-span-2"
											groups={LANGUAGE_GROUPS}
											value={languages}
											onValueChange={handleLanguagesChange}
											error={errors.languages}
										/>

										<Field className="sm:col-span-2" data-invalid={errors.picture ? true : undefined}>
											<FieldLabel htmlFor="picture">Picture</FieldLabel>
											<Input
												id="picture"
												name="picture"
												type="file"
												accept="image/png,image/jpeg,image/webp"
												aria-invalid={errors.picture ? true : undefined}
											/>

											{errors.picture && <FieldError>{errors.picture}</FieldError>}
										</Field>
									</FieldGroup>

									<DialogFooter>
										<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
											Cancel
										</DialogClose>
										<Button type="submit" disabled={processing || languages.length === 0}>
											Create project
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
