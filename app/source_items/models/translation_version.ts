import { belongsTo } from '@adonisjs/lucid/orm';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';
import { DateTime } from 'luxon';

import { TranslationVersionSchema } from '#database/schema';
import User from '#users/models/user';

import DomainEvent from './domain_event.ts';
import Translation from './translation.ts';

export type TranslationVersionInput = Pick<
	TranslationVersion,
	| 'translationId'
	| 'versionNumber'
	| 'textBefore'
	| 'textAfter'
	| 'stateBefore'
	| 'stateAfter'
	| 'changedBy'
	| 'changeSource'
	| 'reason'
	| 'importEventId'
>;

export default class TranslationVersion extends TranslationVersionSchema {
	static async recordMany(inputs: TranslationVersionInput[], transaction: TransactionClientContract) {
		const createdAt = DateTime.now().toSQL({ includeOffset: false });

		for (let index = 0; index < inputs.length; index += 200) {
			await transaction.table('translation_versions').multiInsert(
				inputs.slice(index, index + 200).map((input) => ({
					translation_id: input.translationId,
					version_number: input.versionNumber,
					text_before: input.textBefore,
					text_after: input.textAfter,
					state_before: input.stateBefore,
					state_after: input.stateAfter,
					changed_by: input.changedBy,
					change_source: input.changeSource,
					reason: input.reason,
					import_event_id: input.importEventId,
					created_at: createdAt,
				})),
			);
		}
	}

	@belongsTo(() => Translation)
	declare translation: BelongsTo<typeof Translation>;

	@belongsTo(() => DomainEvent, { foreignKey: 'importEventId' })
	declare importEvent: BelongsTo<typeof DomainEvent> | null;

	@belongsTo(() => User, { foreignKey: 'changedBy' })
	declare changedByUser: BelongsTo<typeof User> | null;
}
