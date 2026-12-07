import { belongsTo, hasMany } from '@adonisjs/lucid/orm';
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations';

import { TranslationSchema } from '#database/schema';
import User from '#users/models/user';

import SourceItem from './source_item.ts';
import TranslationVersion from './translation_version.ts';

export default class Translation extends TranslationSchema {
	@belongsTo(() => SourceItem)
	declare sourceItem: BelongsTo<typeof SourceItem>;

	@belongsTo(() => User, { foreignKey: 'reviewedBy' })
	declare reviewer: BelongsTo<typeof User> | null;

	@belongsTo(() => User, { foreignKey: 'approvedBy' })
	declare approver: BelongsTo<typeof User> | null;

	@belongsTo(() => User, { foreignKey: 'updatedBy' })
	declare updater: BelongsTo<typeof User> | null;

	@hasMany(() => TranslationVersion)
	declare versions: HasMany<typeof TranslationVersion>;
}
