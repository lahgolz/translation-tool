import { hasMany, belongsTo } from '@adonisjs/lucid/orm';
import type { HasMany, BelongsTo } from '@adonisjs/lucid/types/relations';

import { DiscussionThreadSchema } from '#database/schema';
import User from '#users/models/user';

import Comment from './comment.ts';

export default class DiscussionThread extends DiscussionThreadSchema {
	@hasMany(() => Comment, { foreignKey: 'threadId' })
	declare comments: HasMany<typeof Comment>;

	@belongsTo(() => User, { foreignKey: 'resolvedBy' })
	declare resolver: BelongsTo<typeof User> | null;
}
