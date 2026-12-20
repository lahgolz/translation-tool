import { inject } from '@adonisjs/core';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import { DomainEventService, type RecordDomainEventInput } from '#common/services/domain_event_service';

import type { ChangeSource, TranslationState } from '../lib/types.ts';
import Translation from '../models/translation.ts';
import TranslationVersion from '../models/translation_version.ts';

export const CLEARED_REVIEW = {
	reviewedBy: null,
	reviewedAt: null,
	approvedBy: null,
	approvedAt: null,
};

export interface TranslationChange {
	sourceItemId: number;
	languageCode: string;
	current?: Translation | null;
	text: string;
	state: TranslationState;
	details?: Partial<
		Pick<
			Translation,
			'lastSourceLanguageSeen' | 'lastSourceVersionSeen' | 'reviewedBy' | 'reviewedAt' | 'approvedBy' | 'approvedAt'
		>
	>;
	changeSource: ChangeSource;
	reason: string;
	event: Omit<RecordDomainEventInput, 'projectId' | 'actorId' | 'entityId'> & {
		entityId?: number;
		includeTextChange?: true;
		includeStateChange?: true;
	};
}

export function translationIdentity(sourceItemId: number, language: string) {
	return JSON.stringify([sourceItemId, language]);
}

export function requireDistinctTranslations(identities: string[]) {
	if (new Set(identities).size !== identities.length) {
		throw new Error('A batch can change each Source item and language only once.');
	}
}

@inject()
export class TranslationChanges {
	constructor(private domainEvents: DomainEventService) {}

	async write(
		changes: TranslationChange[],
		context: {
			projectId: number;
			actorId: number;
			transaction: TransactionClientContract;
			importEventId?: number | null;
		},
	): Promise<Translation[]> {
		const { projectId, actorId, transaction, importEventId = null } = context;
		const pending = changes.map((change) => ({
			change,
			textBefore: change.current?.text ?? null,
			stateBefore: change.current?.state ?? null,
			versionNumber: (change.current?.versionNumber ?? 0) + 1,
		}));
		const missing = pending.filter(({ change }) => !change.current);
		const inserted = new Map<string, Translation>();

		if (missing.length > 0) {
			const createdAt = DateTime.now().toSQL({ includeOffset: false });

			await transaction.table('translations').multiInsert(
				missing.map(({ change, versionNumber }) => ({
					source_item_id: change.sourceItemId,
					language_code: change.languageCode,
					text: change.text,
					state: change.state,
					version_number: versionNumber,
					last_source_language_seen: change.details?.lastSourceLanguageSeen ?? null,
					last_source_version_seen: change.details?.lastSourceVersionSeen ?? 1,
					reviewed_by: change.details?.reviewedBy ?? null,
					reviewed_at: change.details?.reviewedAt?.toSQL() ?? null,
					approved_by: change.details?.approvedBy ?? null,
					approved_at: change.details?.approvedAt?.toSQL() ?? null,
					updated_by: actorId,
					created_at: createdAt,
					updated_at: createdAt,
				})),
			);

			const translations = await Translation.query({ client: transaction })
				.whereIn(
					'sourceItemId',
					missing.map(({ change }) => change.sourceItemId),
				)
				.whereIn(
					'languageCode',
					missing.map(({ change }) => change.languageCode),
				);

			for (const translation of translations) {
				inserted.set(translationIdentity(translation.sourceItemId, translation.languageCode), translation);
			}
		}

		const translations: Translation[] = [];

		for (const { change, versionNumber } of pending) {
			const { current, sourceItemId, languageCode, text, state, details } = change;
			const translation = current ?? inserted.get(translationIdentity(sourceItemId, languageCode));

			if (!translation) {
				throw new Error('The written translation was not found.');
			}

			if (current) {
				await current
					.merge({ ...details, text, state, versionNumber, updatedBy: actorId })
					.useTransaction(transaction)
					.save();
			}

			translations.push(translation);
		}

		await TranslationVersion.recordMany(
			pending.map(({ change, textBefore, stateBefore, versionNumber }, index) => ({
				translationId: translations[index].id,
				versionNumber,
				textBefore,
				textAfter: change.text,
				stateBefore,
				stateAfter: change.state,
				changedBy: actorId,
				changeSource: change.changeSource,
				reason: change.reason,
				importEventId,
			})),
			transaction,
		);
		await this.domainEvents.recordMany(
			pending.map(({ change, textBefore, stateBefore }, index) => {
				const { entityId, includeTextChange, includeStateChange, metadata, ...event } = change.event;

				return Object.assign(event, {
					projectId,
					actorId,
					entityId: entityId ?? translations[index].id,
					metadata: {
						...metadata,
						...(includeTextChange && { previousText: textBefore, newText: change.text }),
						...(includeStateChange && { previousState: stateBefore, newState: change.state }),
					},
				});
			}),
			transaction,
		);

		return translations;
	}
}
