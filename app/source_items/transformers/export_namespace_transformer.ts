import { BaseTransformer } from '@adonisjs/core/transformers';

import type KeyMetadata from '../models/key_metadata.ts';
import { namespaceFolder } from '../translation_file_format.ts';

export default class ExportNamespaceTransformer extends BaseTransformer<KeyMetadata> {
	toObject() {
		return {
			value: this.resource.namespace || null,
			folder: namespaceFolder(this.resource.namespace),
		};
	}
}
