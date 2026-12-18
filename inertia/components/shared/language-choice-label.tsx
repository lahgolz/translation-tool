import { FlagIcon } from '~/components/shared/flag-icon';
import { formatLanguageLabel, type LanguageChoice } from '~/lib/languages';

export function LanguageChoiceLabel({ language }: { language: LanguageChoice }) {
	return (
		<>
			{'countryCode' in language && <FlagIcon countryCode={language.countryCode} />}
			{formatLanguageLabel(language)}
		</>
	);
}
