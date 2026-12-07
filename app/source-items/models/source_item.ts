import { belongsTo, hasMany, hasOne } from '@adonisjs/lucid/orm';
import type { BelongsTo, HasMany, HasOne } from '@adonisjs/lucid/types/relations';

import { SourceItemSchema } from '#database/schema';
import Project from '#projects/models/project';
import User from '#users/models/user';

import KeyMetadata from './key_metadata.ts';
import Translation from './translation.ts';

export default class SourceItem extends SourceItemSchema {
	@belongsTo(() => Project)
	declare project: BelongsTo<typeof Project>;

	@belongsTo(() => User, { foreignKey: 'createdBy' })
	declare creator: BelongsTo<typeof User>;

	@hasOne(() => KeyMetadata)
	declare keyMetadata: HasOne<typeof KeyMetadata>;

	@hasMany(() => Translation)
	declare translations: HasMany<typeof Translation>;
}
