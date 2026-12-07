import { BaseTransformer } from '@adonisjs/core/transformers';

import type SourceItem from '../models/source_item.ts';

export default class KeyTransformer extends BaseTransformer<SourceItem> {
	toObject() {
		const keyMetadata = this.resource.keyMetadata;
		const sourceTranslation = this.resource.translations.at(0);

		const updatedAt =
			sourceTranslation?.updatedAt && (!keyMetadata.updatedAt || sourceTranslation.updatedAt > keyMetadata.updatedAt)
				? sourceTranslation.updatedAt
				: keyMetadata.updatedAt;

		return {
			id: this.resource.id,
			...this.pick(keyMetadata, ['keyName', 'namespace', 'description', 'tags', 'characterLimit', 'archiveReason']),
			lifecycleState: this.resource.lifecycleState,
			sourceText: sourceTranslation?.text ?? '',
			createdAt: this.resource.createdAt,
			updatedAt,
		};
	}
}
