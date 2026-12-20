import { LanguageChoiceLabel } from '~/components/shared/language-choice-label';
import {
	ComboboxCollection,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxItem,
	ComboboxLabel,
	ComboboxList,
} from '~/components/ui/combobox';
import type { LanguageChoice } from '~/lib/languages';

export function LanguageChoiceList() {
	return (
		<>
			<ComboboxEmpty>No languages found.</ComboboxEmpty>

			<ComboboxList>
				{(group) => (
					<ComboboxGroup key={group.name} items={group.items}>
						<ComboboxLabel>{group.name}</ComboboxLabel>

						<ComboboxCollection>
							{(language: LanguageChoice) => (
								<ComboboxItem key={language.code} value={language}>
									<LanguageChoiceLabel language={language} />
								</ComboboxItem>
							)}
						</ComboboxCollection>
					</ComboboxGroup>
				)}
			</ComboboxList>
		</>
	);
}
