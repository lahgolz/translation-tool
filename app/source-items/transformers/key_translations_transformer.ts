import { BaseTransformer } from '@adonisjs/core/transformers';

import type SourceItem from '../models/source_item.ts';

export default class KeyTranslationsTransformer extends BaseTransformer<SourceItem> {
	toObject() {
		const keyMetadata = this.resource.keyMetadata;

		return {
			id: this.resource.id,
			...this.pick(keyMetadata, ['keyName', 'namespace', 'description', 'tags']),
			lifecycleState: this.resource.lifecycleState,
			translations: this.resource.translations.map((translation) => ({
				languageCode: translation.languageCode,
				text: translation.text,
				state: translation.state,
				versionNumber: translation.versionNumber,
				lastSourceVersionSeen: translation.lastSourceVersionSeen,
			})),
		};
	}
}
