import { LanguageChoiceLabel } from '~/components/shared/language-choice-label';
import { LanguageChoiceList } from '~/components/shared/language-choices';
import {
	Combobox,
	ComboboxChip,
	ComboboxChips,
	ComboboxChipsInput,
	ComboboxContent,
	ComboboxValue,
	useComboboxAnchor,
} from '~/components/ui/combobox';
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field';
import { doesLanguageMatchQuery, formatLanguageLabel, type LanguageChoice, type LanguageGroup } from '~/lib/languages';

type LanguageMultiSelectProps = {
	groups: LanguageGroup[];
	value: LanguageChoice[];
	onValueChange: (next: LanguageChoice[]) => void;
	className?: string;
	description?: string;
	error?: string;
};

export function LanguageMultiSelect({
	groups,
	value,
	onValueChange,
	className,
	description,
	error,
}: LanguageMultiSelectProps) {
	const chipsAnchor = useComboboxAnchor();

	return (
		<Field className={className} data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor="languages">Languages</FieldLabel>

			{description && <FieldDescription>{description}</FieldDescription>}

			<Combobox
				multiple
				autoHighlight
				name="languages[]"
				items={groups}
				value={value}
				onValueChange={onValueChange}
				filter={doesLanguageMatchQuery}
				itemToStringLabel={formatLanguageLabel}
				itemToStringValue={(language) => language.code}
				isItemEqualToValue={(item, selected) => item.code === selected.code}
			>
				<ComboboxChips ref={chipsAnchor}>
					<ComboboxValue>
						{(languages: LanguageChoice[]) => (
							<>
								{languages.map((language) => (
									<ComboboxChip key={language.code}>
										<LanguageChoiceLabel language={language} />
									</ComboboxChip>
								))}
								<ComboboxChipsInput
									id="languages"
									placeholder={languages.length > 0 ? undefined : 'Search by code, language or country...'}
									aria-invalid={error ? true : undefined}
								/>
							</>
						)}
					</ComboboxValue>
				</ComboboxChips>

				<ComboboxContent anchor={chipsAnchor}>
					<LanguageChoiceList />
				</ComboboxContent>
			</Combobox>

			{error && <FieldError>{error}</FieldError>}
		</Field>
	);
}
