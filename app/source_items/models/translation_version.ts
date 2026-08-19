import { belongsTo } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

import { TranslationVersionSchema } from '#database/schema';
import User from '#users/models/user';

import Translation from './translation.ts';

export default class TranslationVersion extends TranslationVersionSchema {
	@belongsTo(() => Translation)
	declare translation: BelongsTo<typeof Translation>;

	@belongsTo(() => User, { foreignKey: 'changedBy' })
	declare changedByUser: BelongsTo<typeof User> | null;
}
