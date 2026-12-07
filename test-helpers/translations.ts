import type { ModelAttributes } from '@adonisjs/lucid/types/model';

import { TranslationFactory } from '#database/factories/translation_factory';
import type SourceItem from '#source-items/models/source_item';
import type Translation from '#source-items/models/translation';

export async function createFRTranslation(
	sourceItem: SourceItem,
	overrides: Partial<ModelAttributes<Translation>> = {},
) {
	return TranslationFactory.merge({
		sourceItemId: sourceItem.id,
		languageCode: 'fr',
		text: 'Se connecter',
		state: 'translated',
		...overrides,
	}).create();
}
