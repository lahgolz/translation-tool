import { belongsTo, column } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

import { DomainEventSchema } from '#database/schema';
import Project from '#projects/models/project';
import User from '#users/models/user';

export default class DomainEvent extends DomainEventSchema {
	@column({
		prepare: (value: Record<string, unknown>) => JSON.stringify(value),
		consume: (value: unknown) =>
			typeof value === 'string' ? (JSON.parse(value) as Record<string, unknown>) : (value as Record<string, unknown>),
	})
	declare metadata: Record<string, unknown>;

	@belongsTo(() => Project)
	declare project: BelongsTo<typeof Project> | null;

	@belongsTo(() => User, { foreignKey: 'actorId' })
	declare actor: BelongsTo<typeof User> | null;
}
