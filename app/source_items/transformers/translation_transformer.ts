import { BaseTransformer } from '@adonisjs/core/transformers';

import type Translation from '../models/translation.ts';

export default class TranslationTransformer extends BaseTransformer<Translation> {
	toObject() {
		return this.pick(this.resource, [
			'id',
			'sourceItemId',
			'languageCode',
			'text',
			'state',
			'versionNumber',
			'lastSourceLanguageSeen',
			'lastSourceVersionSeen',
			'updatedAt',
		]);
	}
}
