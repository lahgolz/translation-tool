import { BaseTransformer } from '@adonisjs/core/transformers';

import type SourceItem from '../models/source_item.ts';
import type { EditorCell, EditorRowAction } from '../services/translation_editor.ts';

export default class KeyTranslationsTransformer extends BaseTransformer<{
	item: SourceItem;
	cells: Record<string, EditorCell>;
	action: EditorRowAction;
}> {
	toObject() {
		const { item, cells, action } = this.resource;

		return {
			id: item.id,
			...this.pick(item.keyMetadata, ['keyName', 'namespace', 'description', 'tags']),
			lifecycleState: item.lifecycleState,
			cells,
			action,
		};
	}
}
