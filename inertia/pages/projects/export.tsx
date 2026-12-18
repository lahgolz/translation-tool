import { HeadlessModal } from 'adonis-inertia-modal/react';
import { useState } from 'react';

import type { Data } from '#generated/data';
import type { ExportFormatOption } from '#source_items/lib/translation_file_format';

import { ExportSelectionField } from '~/components/source-items/export-selection-field';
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
import { Field, FieldError, FieldGroup, FieldLabel, FieldSet } from '~/components/ui/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { findLanguage, formatLanguageLabel, sortProjectLanguages } from '~/lib/languages';
import { downloadExport, type ExportSelection } from '~/lib/source-items/download-export';
import { translationStateLabel } from '~/lib/source-items/translation-state';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	languages: string[];
	namespaces: Data.SourceItems.ExportNamespace[];
	stateOptions: ExportSelection['states'];
	defaultStates: ExportSelection['states'];
	formatOptions: ExportFormatOption[];
	defaultFormat: ExportSelection['format'];
	archiveMediaType: string;
}>;

export default function ExportsCreate({
	project,
	languages,
	namespaces,
	stateOptions,
	defaultStates,
	formatOptions,
	defaultFormat,
	archiveMediaType,
}: PageProps) {
	const [selectedLanguages, setLanguages] = useState(languages);

	const [states, setStates] = useState<string[]>([...defaultStates]);
	const [selectedNamespaces, setNamespaces] = useState(namespaces.map((namespace) => namespace.value ?? ''));
	const [format, setFormat] = useState<ExportSelection['format']>(defaultFormat);
	const [processing, setProcessing] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});

	const download = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();

		const selectedFormat = formatOptions.find((option) => option.value === format);

		if (!selectedFormat) {
			setErrors({ format: 'Choose a supported export format.' });

			return;
		}

		setProcessing(true);
		setErrors({});

		try {
			const result = await downloadExport({
				projectId: project.id,
				selection: {
					languages: selectedLanguages,
					states: states as ExportSelection['states'],
					namespaces: selectedNamespaces.map((namespace) => namespace || null),
					format,
				},
				format: selectedFormat,
				archiveMediaType,
			});

			setErrors(result);
		} catch (error) {
			setErrors({ download: error instanceof Error ? error.message : 'Could not export translations.' });
		}

		setProcessing(false);
	};

	const languageChoices = sortProjectLanguages(project.languages, project.defaultLanguage).map((code) => {
		const language = findLanguage(code);

		return { value: code, label: language ? formatLanguageLabel(language) : code };
	});
	const stateChoices = stateOptions.map((state) => ({ value: state, label: translationStateLabel(state) }));
	const namespaceChoices = namespaces.map((namespace) => ({
		value: namespace.value ?? '',
		label: namespace.value ?? 'No namespace',
	}));

	return (
		<HeadlessModal>
			{({ close }) => (
				<Dialog open onOpenChange={(open) => !open && !processing && close()}>
					<DialogContent className="sm:max-w-2xl" showCloseButton={!processing}>
						<form onSubmit={download} className="flex flex-col gap-6">
							<DialogHeader>
								<DialogTitle>Export translations</DialogTitle>
								<DialogDescription>Download active keys from {project.name}.</DialogDescription>
							</DialogHeader>

							<FieldSet disabled={processing}>
								<FieldGroup className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
									<ExportSelectionField
										name="export-languages"
										label="Languages"
										choices={languageChoices}
										selected={selectedLanguages}
										onChange={setLanguages}
										error={errors.languages}
										disabled={processing}
									/>

									<ExportSelectionField
										name="export-states"
										label="Review states"
										choices={stateChoices}
										selected={states}
										onChange={setStates}
										error={errors.states}
										disabled={processing}
									/>

									<ExportSelectionField
										name="export-namespaces"
										label="Namespaces"
										choices={namespaceChoices}
										selected={selectedNamespaces}
										onChange={setNamespaces}
										error={errors.namespaces}
										disabled={processing}
									/>

									<Field data-invalid={errors.format ? true : undefined}>
										<FieldLabel htmlFor="export-format">Format</FieldLabel>
										<Select value={format} onValueChange={(value) => value && setFormat(value)} items={formatOptions}>
											<SelectTrigger id="export-format" aria-invalid={Boolean(errors.format)}>
												<SelectValue />
											</SelectTrigger>

											<SelectContent>
												<SelectGroup>
													{formatOptions.map((choice) => (
														<SelectItem key={choice.value} value={choice.value}>
															{choice.label}
														</SelectItem>
													))}
												</SelectGroup>
											</SelectContent>
										</Select>

										{errors.format && <FieldError>{errors.format}</FieldError>}
									</Field>
								</FieldGroup>
							</FieldSet>

							{errors.download && <FieldError>{errors.download}</FieldError>}

							<DialogFooter>
								<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
									Close
								</DialogClose>

								<Button type="submit" disabled={processing}>
									{processing ? 'Exporting...' : 'Download export'}
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
