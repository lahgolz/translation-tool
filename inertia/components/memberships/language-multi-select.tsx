import { FlagIcon } from '~/components/shared/flag-icon';
import {
	Combobox,
	ComboboxChip,
	ComboboxChips,
	ComboboxChipsInput,
	ComboboxCollection,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxItem,
	ComboboxList,
	ComboboxValue,
	useComboboxAnchor,
} from '~/components/ui/combobox';
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field';
import { formatLanguageLabel, type LanguageOption } from '~/lib/languages';

interface LanguageMultiSelectProps {
	languageChoices: LanguageOption[];
	value: LanguageOption[];
	onValueChange: (next: LanguageOption[]) => void;
	error?: string;
}

export function LanguageMultiSelect({ languageChoices, value, onValueChange, error }: LanguageMultiSelectProps) {
	const chipsAnchor = useComboboxAnchor();

	return (
		<Field data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor="languages">Languages</FieldLabel>
			<FieldDescription>Assigned languages control edit/review capability, not visibility.</FieldDescription>
			<Combobox
				multiple
				autoHighlight
				name="languages[]"
				items={languageChoices}
				value={value}
				onValueChange={onValueChange}
				itemToStringLabel={(language) => formatLanguageLabel(language)}
				itemToStringValue={(language) => language.code}
			>
				<ComboboxChips ref={chipsAnchor}>
					<ComboboxValue>
						{(languages: LanguageOption[]) => (
							<>
								{languages.map((language) => (
									<ComboboxChip key={language.code}>
										<FlagIcon countryCode={language.countryCode} />
										{formatLanguageLabel(language)}
									</ComboboxChip>
								))}

								<ComboboxChipsInput
									id="languages"
									placeholder={languages.length > 0 ? undefined : 'Select project languages...'}
									aria-invalid={error ? true : undefined}
								/>
							</>
						)}
					</ComboboxValue>
				</ComboboxChips>

				<ComboboxContent anchor={chipsAnchor}>
					<ComboboxEmpty>No languages found.</ComboboxEmpty>
					<ComboboxList>
						<ComboboxCollection>
							{(language: LanguageOption) => (
								<ComboboxItem key={language.code} value={language}>
									<FlagIcon countryCode={language.countryCode} />
									{formatLanguageLabel(language)}
								</ComboboxItem>
							)}
						</ComboboxCollection>
					</ComboboxList>
				</ComboboxContent>
			</Combobox>

			{error && <FieldError>{error}</FieldError>}
		</Field>
	);
}
