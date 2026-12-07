import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';
import { useState } from 'react';

import { FlagIcon } from '~/components/shared/flag-icon';
import { Button } from '~/components/ui/button';
import {
	Combobox,
	ComboboxChip,
	ComboboxChips,
	ComboboxChipsInput,
	ComboboxCollection,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxItem,
	ComboboxLabel,
	ComboboxList,
	ComboboxValue,
	useComboboxAnchor,
} from '~/components/ui/combobox';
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
import { formatLanguageLabel, LANGUAGE_GROUPS, doesLanguageMatchQuery, type LanguageOption } from '~/lib/languages';
import type { FormErrors } from '~/types';

export default function ProjectsCreate() {
	const chipsAnchor = useComboboxAnchor();

	const [languages, setLanguages] = useState<LanguageOption[]>([]);
	const [defaultLanguage, setDefaultLanguage] = useState<string | undefined>(undefined);

	const handleLanguagesChange = (next: LanguageOption[]) => {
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
						<Form route="projects.store" onSuccess={close}>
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
												onValueChange={(language: LanguageOption | null) => setDefaultLanguage(language?.code)}
												itemToStringLabel={(language: LanguageOption) => formatLanguageLabel(language)}
												itemToStringValue={(language: LanguageOption) => language.code}
											>
												<SelectTrigger id="defaultLanguage" aria-invalid={errors.defaultLanguage ? true : undefined}>
													<SelectValue placeholder="Select a default language" />
												</SelectTrigger>

												<SelectContent>
													<SelectGroup>
														{languages.map((language) => (
															<SelectItem key={language.code} value={language}>
																<FlagIcon countryCode={language.countryCode} />
																{formatLanguageLabel(language)}
															</SelectItem>
														))}
													</SelectGroup>
												</SelectContent>
											</Select>

											{errors.defaultLanguage && <FieldError>{errors.defaultLanguage}</FieldError>}
										</Field>

										<Field className="sm:col-span-2" data-invalid={errors.languages ? true : undefined}>
											<FieldLabel htmlFor="languages">Languages</FieldLabel>
											<Combobox
												multiple
												autoHighlight
												name="languages[]"
												items={LANGUAGE_GROUPS}
												value={languages}
												onValueChange={handleLanguagesChange}
												filter={(language: LanguageOption, query: string) => doesLanguageMatchQuery(language, query)}
												itemToStringLabel={(language: LanguageOption) => formatLanguageLabel(language)}
												itemToStringValue={(language: LanguageOption) => language.code}
											>
												<ComboboxChips ref={chipsAnchor}>
													<ComboboxValue>
														{(values: LanguageOption[]) => (
															<>
																{values.map((language) => (
																	<ComboboxChip key={language.code}>
																		<FlagIcon countryCode={language.countryCode} />
																		{formatLanguageLabel(language)}
																	</ComboboxChip>
																))}
																<ComboboxChipsInput
																	id="languages"
																	placeholder={values.length > 0 ? undefined : 'Search by code, language or country...'}
																	aria-invalid={errors.languages ? true : undefined}
																/>
															</>
														)}
													</ComboboxValue>
												</ComboboxChips>

												<ComboboxContent anchor={chipsAnchor}>
													<ComboboxEmpty>No languages found.</ComboboxEmpty>
													<ComboboxList>
														{(group) => (
															<ComboboxGroup key={group.name} items={group.items}>
																<ComboboxLabel>{group.name}</ComboboxLabel>
																<ComboboxCollection>
																	{(language: LanguageOption) => (
																		<ComboboxItem key={language.code} value={language}>
																			<FlagIcon countryCode={language.countryCode} />
																			{formatLanguageLabel(language)}
																		</ComboboxItem>
																	)}
																</ComboboxCollection>
															</ComboboxGroup>
														)}
													</ComboboxList>
												</ComboboxContent>
											</Combobox>

											{errors.languages && <FieldError>{errors.languages}</FieldError>}
										</Field>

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
