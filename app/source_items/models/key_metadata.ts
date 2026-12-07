import { belongsTo, column } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

import { KeyMetadatumSchema } from '#database/schema';
import Project from '#projects/models/project';
import User from '#users/models/user';

import SourceItem from './source_item.ts';

export default class KeyMetadata extends KeyMetadatumSchema {
	@column({
		prepare: (value: string[]) => JSON.stringify(value),
		consume: (value: unknown) => (typeof value === 'string' ? (JSON.parse(value) as string[]) : (value as string[])),
	})
	declare tags: string[];

	@belongsTo(() => SourceItem)
	declare sourceItem: BelongsTo<typeof SourceItem>;

	@belongsTo(() => Project)
	declare project: BelongsTo<typeof Project>;

	@belongsTo(() => User, { foreignKey: 'archivedBy' })
	declare archivedByUser: BelongsTo<typeof User> | null;

	@belongsTo(() => SourceItem, { foreignKey: 'supersededBySourceItemId' })
	declare supersededBy: BelongsTo<typeof SourceItem> | null;
}
