import { belongsTo } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

import { MembershipLanguageSchema } from '#database/schema';

import Membership from './membership.ts';

export default class MembershipLanguage extends MembershipLanguageSchema {
	@belongsTo(() => Membership)
	declare membership: BelongsTo<typeof Membership>;
}
