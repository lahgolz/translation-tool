import { belongsTo } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

import { CommentSchema } from '#database/schema';
import User from '#users/models/user';

export default class Comment extends CommentSchema {
	@belongsTo(() => User, { foreignKey: 'createdBy' })
	declare author: BelongsTo<typeof User> | null;
}
