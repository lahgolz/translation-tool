import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import { EditorRejection } from '../lib/editor_rejection.ts';
import { assertEditorSource } from '../lib/editor_source.ts';
import { editorSourceVersion, editorValueVersion, type EditorVersion } from '../lib/editor_version.ts';
import { type ProjectWrite, withProjectWrite } from '../lib/project_write.ts';
import { canEditSourceItem } from '../lib/source_item_lifecycle.ts';
import {
	canApplyReviewDecision,
	REVIEW_TRANSITIONS,
	sourceChangeInvalidatesTranslation,
	type ReviewDecision,
} from '../lib/translation_review.ts';
import type { TranslationState } from '../lib/types.ts';
import type SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import TranslationVersion from '../models/translation_version.ts';
import { editorActions, KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { SourceItemService, type UpdateKeyInput } from './source_item_service.ts';
import { CLEARED_REVIEW, TranslationChanges, type TranslationChange } from './translation_changes.ts';
import { TranslationService } from './translation_service.ts';

type EditorWrite =
	| { kind: 'edit'; text: string; minorChange?: boolean; confirmUnchanged?: boolean }
	| { kind: 'review'; decision: ReviewDecision; reason?: string }
	| { kind: 'key'; data: UpdateKeyInput }
	| { kind: 'restore'; versionId: number };

@inject()
export class EditorWrites {
	// oxlint-disable-next-line max-params
	constructor(
		private policy: KeyPolicy,
		private query: SourceItemQuery,
		private sourceItems: SourceItemService,
		private translations: TranslationService,
		private changes: TranslationChanges,
	) {}

	// oxlint-disable-next-line sonarjs/cognitive-complexity
	async submit({
		project,
		itemId,
		language,
		actor,
		version,
		write,
	}: {
		project: Project;
		itemId: number | string;
		language: string;
		actor: User;
		version: EditorVersion;
		write: EditorWrite;
	}) {
		// oxlint-disable-next-line sonarjs/cognitive-complexity
		return withProjectWrite(project, async (scope) => {
			const { project: locked, transaction: client } = scope;

			assertEditorSource(locked.defaultLanguage, version.expectedDefaultLanguage);

			if (locked.languages.every(({ languageCode }) => languageCode !== language)) {
				throw new EditorRejection('The selected language is no longer enabled for this project.');
			}

			const item = await this.query.findEditorKey({
				project: locked,
				id: itemId,
				languages:
					write.kind === 'restore' && language === locked.defaultLanguage
						? locked.languages.map(({ languageCode }) => languageCode)
						: [language],
				client,
			});
			const value = item.translations.find(({ languageCode }) => languageCode === language);
			const isSource = language === locked.defaultLanguage;
			const permissions = await this.policy.editorPermissions(actor, locked, client);
			const actions = editorActions({
				permissions,
				lifecycleState: item.lifecycleState,
				language,
				isSource,
				translation: value,
			});

			if (!canEditSourceItem(item.lifecycleState)) {
				throw new EditorRejection(
					{
						review: 'Only active keys can be reviewed.',
						edit: isSource ? 'Only active keys can be updated.' : 'Only active keys can be translated.',
						key: 'Only active keys can be updated.',
						restore: 'Only active keys can be restored.',
					}[write.kind],
				);
			}

			if (write.kind !== 'review' && !actions.canEdit) {
				throw new EditorRejection(
					isSource
						? "You don't have permission to edit source text."
						: "You don't have permission to edit this language.",
				);
			}

			if (editorValueVersion(value) !== version.expectedValue) {
				throw new EditorRejection(
					isSource
						? 'The saved source text or its review state changed. Load the latest values before submitting again.'
						: 'The saved translation or its review state changed. Load the latest values before submitting again.',
				);
			}

			if (!isSource) {
				const source = item.translations.find(({ languageCode }) => languageCode === locked.defaultLanguage);

				if ((await editorSourceVersion(source, client)) !== version.expectedSource) {
					throw new EditorRejection('The source text changed. Load the latest values before submitting again.');
				}
			}

			await (write.kind === 'restore'
				? this.restore({ scope, item, language, actor, value, permissions, versionId: write.versionId })
				: this.apply({ scope, item, language, actor, write, actions }));

			return { id: item.id, isSource };
		});
	}

	private async restore({
		scope,
		item,
		language,
		actor,
		value,
		permissions,
		versionId,
	}: {
		scope: ProjectWrite;
		item: SourceItem;
		language: string;
		actor: User;
		value: Translation | undefined;
		permissions: Awaited<ReturnType<KeyPolicy['editorPermissions']>>;
		versionId: number;
	}) {
		const { project: locked, transaction: client } = scope;

		if (!value) {
			throw new EditorRejection('This version could not be found.');
		}

		const isSource = language === locked.defaultLanguage;
		const historical = await TranslationVersion.query({ client })
			.where('translationId', value.id)
			.where('id', versionId)
			.first();

		if (!historical) {
			throw new EditorRejection('This version could not be found.');
		}

		const codes =
			historical.stateAfter === 'approved' ? permissions.approvableLanguageCodes : permissions.reviewableLanguageCodes;

		if (
			codes !== null &&
			(historical.stateAfter === 'approved' || historical.stateAfter === 'reviewed') &&
			!codes.includes(language)
		) {
			throw new EditorRejection("You don't have permission to restore this review state.");
		}

		const state =
			!isSource && (historical.stateAfter === 'reviewed' || historical.stateAfter === 'approved')
				? 'outdated'
				: (historical.stateAfter as TranslationState);
		const changes: TranslationChange[] = [
			{
				sourceItemId: item.id,
				languageCode: language,
				current: value,
				text: historical.textAfter,
				state,
				details: CLEARED_REVIEW,
				changeSource: 'restore',
				reason: `Restored version ${historical.versionNumber}`,
				event: {
					eventType: 'translation.restored',
					entityType: 'translation',
					summary: `Restored translation version ${historical.versionNumber}`,
					includeTextChange: true,
					includeStateChange: true,
					metadata: { restoredVersionId: historical.id, languageCode: language },
				},
			},
		];

		if (isSource && value.text !== historical.textAfter) {
			const targets = await Translation.query({ client }).where('sourceItemId', item.id);

			for (const target of targets) {
				if (!sourceChangeInvalidatesTranslation(language, target)) {
					continue;
				}

				changes.push({
					sourceItemId: item.id,
					languageCode: target.languageCode,
					current: target,
					text: target.text,
					state: 'outdated',
					changeSource: 'source_change',
					reason: 'Source text changed',
					event: {
						eventType: 'translation.outdated',
						entityType: 'translation',
						summary: 'Translation became outdated',
						includeStateChange: true,
						metadata: { languageCode: target.languageCode },
					},
				});
			}
		}

		await this.changes.write(changes, { projectId: locked.id, actorId: actor.id, transaction: client });
	}

	private async apply({
		scope,
		item,
		language,
		actor,
		write,
		actions,
	}: {
		scope: ProjectWrite;
		item: SourceItem;
		language: string;
		actor: User;
		write: Exclude<EditorWrite, { kind: 'restore' }>;
		actions: ReturnType<typeof editorActions>;
	}) {
		const { project, transaction } = scope;

		if (write.kind === 'review') {
			if (!actions.reviewDecisions.includes(write.decision)) {
				this.rejectReview({ project, item, language, decision: write.decision });
			}

			await this.translations.reviewDecision({
				project,
				sourceItem: item,
				languageCode: language,
				decision: write.decision,
				actor,
				reason: write.reason,
				client: scope,
			});
		} else if (write.kind === 'key') {
			const permissions = await this.policy.permissions(actor, project, transaction);

			await this.sourceItems.updateKey({
				project,
				sourceItem: item,
				data: write.data,
				actor,
				permissions,
				client: scope,
			});
		} else if (language === project.defaultLanguage) {
			await this.sourceItems.updateSourceText({
				project,
				sourceItem: item,
				newText: write.text,
				actor,
				options: { minorChange: write.minorChange ?? false },
				client: scope,
			});
		} else {
			await this.translations.update({
				project,
				sourceItem: item,
				languageCode: language,
				text: write.text,
				actor,
				client: scope,
				options: {
					confirmUnchanged: write.confirmUnchanged,
				},
			});
		}
	}

	private rejectReview({
		project,
		item,
		language,
		decision,
	}: {
		project: Project;
		item: SourceItem;
		language: string;
		decision: ReviewDecision;
	}): never {
		const current = item.translations.find(({ languageCode }) => languageCode === language);

		if (!current?.text) {
			throw new EditorRejection('Only translations with text can be reviewed.');
		}

		if (!canApplyReviewDecision(current, decision)) {
			const subject = language === project.defaultLanguage ? 'source text' : 'translation';
			const { label } = REVIEW_TRANSITIONS[decision];

			throw new EditorRejection(`Cannot ${label} a ${subject} in the ${current.state} state.`);
		}

		throw new EditorRejection("You don't have permission to review this language.");
	}
}
