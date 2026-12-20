import { BaseTransformer } from '@adonisjs/core/transformers';

import { namespaceFolder } from '../lib/translation_file_format.ts';
import type KeyMetadata from '../models/key_metadata.ts';

export default class ExportNamespaceTransformer extends BaseTransformer<Pick<KeyMetadata, 'namespace'>> {
	toObject() {
		return {
			value: this.resource.namespace || null,
			folder: namespaceFolder(this.resource.namespace),
		};
	}
}
