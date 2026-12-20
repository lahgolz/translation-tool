import { BaseTransformer } from '@adonisjs/core/transformers';

import type { KeyLifecycleAction } from '../lib/source_item_lifecycle.ts';
import type SourceItem from '../models/source_item.ts';
import type { EditorCell } from '../services/translation_editor.ts';

export default class KeyTranslationsTransformer extends BaseTransformer<{
	item: SourceItem;
	cells: Record<string, EditorCell>;
	actions: KeyLifecycleAction[];
	openThreadCount: number;
}> {
	toObject() {
		const { item, cells, actions, openThreadCount } = this.resource;

		return {
			id: item.id,
			...this.pick(item.keyMetadata, ['keyName', 'namespace', 'description', 'tags']),
			lifecycleState: item.lifecycleState,
			openThreadCount,
			cells,
			actions,
		};
	}
}
