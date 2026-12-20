import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type { EditorLocation } from '../lib/editor_location.ts';
import { editorSourceVersion, editorValueVersion } from '../lib/editor_version.ts';
import type { EditorKeyPosition } from '../lib/key_order.ts';
import { canEditSourceItem, keyLifecycleActions } from '../lib/source_item_lifecycle.ts';
import type { ReviewDecision } from '../lib/translation_review.ts';
import type SourceItem from '../models/source_item.ts';
import type Translation from '../models/translation.ts';
import { editorActions, KeyPolicy } from '../policies/key_policy.ts';
import { openThreadCounts } from '../queries/discussion_query.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import TranslationTransformer from '../transformers/translation_transformer.ts';

const PAGE_SIZE = 50;

export type EditorCell = {
	text: string;
	state: string | null;
	openThreadCount: number;
	canEdit: boolean;
	reviewDecisions: ReviewDecision[];
};

type EditorPermissions = Awaited<ReturnType<KeyPolicy['editorPermissions']>>;

function cell({
	item,
	translation,
	language,
	isSource,
	permissions,
	openCount = 0,
}: {
	item: SourceItem;
	translation: Translation | null;
	language: string;
	isSource: boolean;
	permissions: EditorPermissions;
	openCount?: number;
}): EditorCell {
	return {
		text: translation?.text ?? '',
		openThreadCount: openCount,
		state: translation?.state ?? null,
		...editorActions({
			permissions,
			lifecycleState: item.lifecycleState,
			language,
			isSource,
			translation: translation ?? undefined,
		}),
	};
}

function row({
	item,
	project,
	location,
	permissions,
	counts,
}: {
	item: SourceItem;
	project: Project;
	location: EditorLocation;
	permissions: EditorPermissions;
	counts?: Map<string | null, number>;
}) {
	const translations = new Map(item.translations.map((translation) => [translation.languageCode, translation]));
	const cells = Object.fromEntries(
		[...new Set([project.defaultLanguage, ...location.languageCodes])].map((language) => [
			language,
			cell({
				item,
				translation: translations.get(language) ?? null,
				language,
				isSource: language === project.defaultLanguage,
				permissions,
				openCount: counts?.get(language) ?? 0,
			}),
		]),
	);

	return {
		item,
		cells,
		openThreadCount: counts?.get(null) ?? 0,
		actions: keyLifecycleActions(item.lifecycleState, permissions),
	};
}

@inject()
export class TranslationEditor {
	constructor(
		private query: SourceItemQuery,
		private policy: KeyPolicy,
	) {}

	async window({
		project,
		user,
		location,
		before,
	}: {
		project: Project;
		user: User;
		location: EditorLocation;
		before?: EditorKeyPosition;
	}) {
		const [items, permissions, total] = await Promise.all([
			this.query.editorPage({
				project,
				location,
				limit: PAGE_SIZE + 1,
				before,
			}),
			this.policy.editorPermissions(user, project),
			this.query.editorCount(project, location),
		]);
		const visible = items.slice(0, PAGE_SIZE);
		const last = visible.at(-1);
		const counts = await openThreadCounts(visible.map((item) => item.id));

		return {
			context: location.windowContext,
			total,
			data: visible.map((item) =>
				new KeyTranslationsTransformer(
					row({ item, project, location, permissions, counts: counts.get(item.id) }),
				).toObject(),
			),
			nextPosition:
				last && items.length > PAGE_SIZE
					? {
							namespace: String(last.$extras.editor_namespace),
							keyName: String(last.$extras.editor_key_name),
						}
					: null,
		};
	}

	async changedKey({
		project,
		user,
		location,
		id,
	}: {
		project: Project;
		user: User;
		location: EditorLocation;
		id: number;
	}) {
		const [item, total] = await Promise.all([
			this.query.editorKeys(project, location).where('source_items.id', id).first(),
			this.query.editorCount(project, location),
		]);

		if (!item) {
			return { context: location.windowContext, filters: location.filters, id, row: null, total };
		}

		const [permissions, counts] = await Promise.all([
			this.policy.editorPermissions(user, project),
			openThreadCounts([item.id]),
		]);

		return {
			context: location.windowContext,
			filters: location.filters,
			id,
			total,
			row: new KeyTranslationsTransformer(
				row({ item, project, location, permissions, counts: counts.get(item.id) }),
			).toObject(),
		};
	}

	async filterOptions(project: Project, location: EditorLocation) {
		return this.query.filterOptions(project, location.state);
	}

	async key(project: Project, id: string | number) {
		const item = await this.query.findEditorKey({ project, id, languages: [] });
		const source = item.translations.find(({ languageCode }) => languageCode === project.defaultLanguage) ?? null;

		return { item, keyItem: KeyTransformer.transform({ item, source }) };
	}

	async translation({
		project,
		user,
		id,
		language,
	}: {
		project: Project;
		user: User;
		id: string | number;
		language: string;
	}) {
		const isLanguageEnabled = project.languages.some(({ languageCode }) => languageCode === language);
		const [item, permissions] = await Promise.all([
			this.query.findEditorKey({ project, id, languages: [language] }),
			this.policy.editorPermissions(user, project),
		]);
		const source = item.translations.find(({ languageCode }) => languageCode === project.defaultLanguage) ?? null;
		const translation = item.translations.find(({ languageCode }) => languageCode === language) ?? null;
		const isSourceMode = language === project.defaultLanguage;
		const { canEdit, reviewDecisions } = cell({ item, translation, language, isSource: isSourceMode, permissions });

		return {
			keyItem: KeyTransformer.transform({ item, source }),
			translation: TranslationTransformer.transform(translation),
			languageCode: language,
			sourceMode: isSourceMode,
			editorVersion: {
				expectedDefaultLanguage: project.defaultLanguage,
				expectedValue: editorValueVersion(translation ?? undefined),
				expectedSource: await editorSourceVersion(source ?? undefined),
			},
			readOnly: !canEditSourceItem(item.lifecycleState),
			isLanguageEnabled,
			canEdit: isLanguageEnabled && canEdit,
			reviewDecisions: isLanguageEnabled ? reviewDecisions : [],
		};
	}
}
