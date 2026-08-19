import type { TransactionClientContract } from '@adonisjs/lucid/types/database';

import DomainEvent from '../models/domain_event.ts';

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

export default new DomainEventService();
