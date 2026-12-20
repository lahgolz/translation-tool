import { Form } from '@adonisjs/inertia/react';
import { useState } from 'react';

import type { Data } from '#generated/data';

import { LanguageListItem } from '~/components/projects/language-list-item';
import { LanguageChoiceList } from '~/components/shared/language-choices';
import { Button } from '~/components/ui/button';
import { Combobox, ComboboxContent, ComboboxInput } from '~/components/ui/combobox';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import {
	formatLanguageLabel,
	groupLanguages,
	LANGUAGES,
	doesLanguageMatchQuery,
	sortProjectLanguages,
	type LanguageChoice,
} from '~/lib/languages';
import type { FormErrors } from '~/types';

export function ProjectLanguages({ project }: { project: Data.Projects.Project }) {
	const [selectedLanguage, setSelectedLanguage] = useState<LanguageChoice | null>(null);

	const availableLanguageGroups = groupLanguages(
		LANGUAGES.filter((language) => !project.languages.includes(language.code)),
	);

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-3">
				{sortProjectLanguages(project.languages, project.defaultLanguage).map((code) => (
					<LanguageListItem key={code} project={project} code={code} />
				))}
			</div>

			<Form
				route="projects.languages.store"
				routeParams={{ projectId: project.id }}
				options={{ preserveState: true, preserveScroll: true }}
				onSuccess={(page) => {
					if (page.flash.success) {
						setSelectedLanguage(null);
					}
				}}
			>
				{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
					<FieldGroup>
						<Field data-invalid={errors.language ? true : undefined}>
							<FieldLabel htmlFor="language">Add a language</FieldLabel>

							<Combobox
								autoHighlight
								name="language"
								items={availableLanguageGroups}
								value={selectedLanguage}
								onValueChange={setSelectedLanguage}
								filter={doesLanguageMatchQuery}
								itemToStringLabel={formatLanguageLabel}
								itemToStringValue={(language) => language.code}
							>
								<ComboboxInput
									id="language"
									placeholder="Search by code, language or country..."
									aria-invalid={errors.language ? true : undefined}
								/>
								<ComboboxContent>
									<LanguageChoiceList />
								</ComboboxContent>
							</Combobox>

							{errors.language && <FieldError>{errors.language}</FieldError>}
						</Field>

						<div className="self-start">
							<Button type="submit" disabled={processing || !selectedLanguage}>
								Add language
							</Button>
						</div>
					</FieldGroup>
				)}
			</Form>
		</div>
	);
}
