import factory from '@adonisjs/lucid/factories';

import SourceItem from '#source_items/models/source_item';

export const SourceItemFactory = factory
	.define(SourceItem, () => {
		return {
			type: 'key' as const,
			lifecycleState: 'active' as const,
		};
	})
	.build();
