import { BaseTransformer } from '@adonisjs/core/transformers';

import type SourceItem from '../models/source_item.ts';
import type Translation from '../models/translation.ts';

export default class KeyTransformer extends BaseTransformer<{ item: SourceItem; source: Translation | null }> {
	toObject() {
		const { item, source: sourceTranslation } = this.resource;
		const keyMetadata = item.keyMetadata;

		const updatedAt =
			sourceTranslation?.updatedAt && (!keyMetadata.updatedAt || sourceTranslation.updatedAt > keyMetadata.updatedAt)
				? sourceTranslation.updatedAt
				: keyMetadata.updatedAt;

		return {
			id: item.id,
			...this.pick(keyMetadata, ['keyName', 'namespace', 'description', 'tags', 'characterLimit', 'archiveReason']),
			lifecycleState: item.lifecycleState,
			sourceText: sourceTranslation?.text ?? '',
			createdAt: item.createdAt,
			updatedAt,
		};
	}
}
