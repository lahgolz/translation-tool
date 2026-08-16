import { belongsTo } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

import { InvitationLanguageSchema } from '#database/schema';

import Invitation from './invitation.ts';

export default class InvitationLanguage extends InvitationLanguageSchema {
	@belongsTo(() => Invitation)
	declare invitation: BelongsTo<typeof Invitation>;
}
