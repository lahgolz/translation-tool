import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import DomainEvent from '../models/domain_event.ts';

const BATCH_SIZE = 200;

export interface RecordDomainEventInput {
	projectId?: number | null;
	actorId?: number | null;
	eventType: string;
	entityType: string;
	entityId: number;
	summary: string;
	metadata?: Record<string, unknown>;
}

export class DomainEventService {
	async recordMany(inputs: RecordDomainEventInput[], transaction: TransactionClientContract) {
		const createdAt = DateTime.now().toSQL({ includeOffset: false });

		for (let index = 0; index < inputs.length; index += BATCH_SIZE) {
			await transaction.table('domain_events').multiInsert(
				inputs.slice(index, index + BATCH_SIZE).map((input) => ({
					project_id: input.projectId ?? null,
					actor_id: input.actorId ?? null,
					event_type: input.eventType,
					entity_type: input.entityType,
					entity_id: input.entityId,
					summary: input.summary,
					metadata: JSON.stringify(input.metadata ?? {}),
					created_at: createdAt,
				})),
			);
		}
	}

	async record(input: RecordDomainEventInput, transaction: TransactionClientContract) {
		return DomainEvent.create(
			{
				projectId: input.projectId ?? null,
				actorId: input.actorId ?? null,
				eventType: input.eventType,
				entityType: input.entityType,
				entityId: input.entityId,
				summary: input.summary,
				metadata: input.metadata ?? {},
			},
			{ client: transaction },
		);
	}
}

export default DomainEventService;
