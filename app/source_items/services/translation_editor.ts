import { inject } from '@adonisjs/core';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type { EditorLocation } from '../lib/editor_location.ts';
import { editorSourceVersion, editorValueVersion } from '../lib/editor_version.ts';
import { canEditSourceItem, canRestoreSourceItem } from '../lib/source_item_lifecycle.ts';
import type { ReviewDecision } from '../lib/translation_review.ts';
import type SourceItem from '../models/source_item.ts';
import type Translation from '../models/translation.ts';
import { editorActions, KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import TranslationTransformer from '../transformers/translation_transformer.ts';

const PAGE_SIZE = 50;

export type EditorCell = {
	text: string;
	state: string | null;
	canEdit: boolean;
	reviewDecisions: ReviewDecision[];
};

export type EditorRowAction = 'trash' | 'restore' | null;
type EditorPermissions = Awaited<ReturnType<KeyPolicy['editorPermissions']>>;

function cell(
	item: SourceItem,
	translation: Translation | null,
	language: string,
	isSource: boolean,
	permissions: EditorPermissions,
): EditorCell {
	return {
		text: translation?.text ?? '',
		state: translation?.state ?? null,
		...editorActions(permissions, item.lifecycleState, language, isSource, translation ?? undefined),
	};
}

function row(item: SourceItem, project: Project, location: EditorLocation, permissions: EditorPermissions) {
	const translations = new Map(item.translations.map((translation) => [translation.languageCode, translation]));
	const cells = Object.fromEntries(
		[...new Set([project.defaultLanguage, ...location.languageCodes])].map((language) => [
			language,
			cell(item, translations.get(language) ?? null, language, language === project.defaultLanguage, permissions),
		]),
	);
	let action: EditorRowAction = null;

	if (canEditSourceItem(item.lifecycleState) && permissions.canTrash) {
		action = 'trash';
	} else if (canRestoreSourceItem(item.lifecycleState, permissions)) {
		action = 'restore';
	}

	return { item, cells, action };
}

@inject()
export class TranslationEditor {
	constructor(
		private query: SourceItemQuery,
		private policy: KeyPolicy,
	) {}

	async window(project: Project, user: User, location: EditorLocation, before?: number) {
		const [items, permissions] = await Promise.all([
			this.query
				.editorKeys(project, location.state, location.languageCodes)
				.if(before !== undefined, (query) => query.where('id', '<', before ?? 0))
				.orderBy('id', 'desc')
				.limit(PAGE_SIZE + 1),
			this.policy.editorPermissions(user, project),
		]);
		const visible = items.slice(0, PAGE_SIZE);

		return {
			context: location.windowContext,
			data: visible.map((item) => new KeyTranslationsTransformer(row(item, project, location, permissions)).toObject()),
			nextCursor: items.length > PAGE_SIZE ? (visible.at(-1)?.id ?? null) : null,
		};
	}

	async changedKey(project: Project, user: User, location: EditorLocation, id: number) {
		const item = await this.query.editorKeys(project, location.state, location.languageCodes).where('id', id).first();

		if (!item) {
			return { context: location.windowContext, filters: location.filters, id, row: null };
		}

		const permissions = await this.policy.editorPermissions(user, project);

		return {
			context: location.windowContext,
			filters: location.filters,
			id,
			row: new KeyTranslationsTransformer(row(item, project, location, permissions)).toObject(),
		};
	}

	async key(project: Project, id: string | number) {
		const item = await this.query.findEditorKey(project, id, []);
		const source = item.translations.find(({ languageCode }) => languageCode === project.defaultLanguage) ?? null;

		return { item, keyItem: KeyTransformer.transform({ item, source }) };
	}

	async translation(project: Project, user: User, id: string | number, language: string) {
		const isLanguageEnabled = project.languages.some(({ languageCode }) => languageCode === language);
		const [item, permissions] = await Promise.all([
			this.query.findEditorKey(project, id, [language]),
			this.policy.editorPermissions(user, project),
		]);
		const source = item.translations.find(({ languageCode }) => languageCode === project.defaultLanguage) ?? null;
		const translation = item.translations.find(({ languageCode }) => languageCode === language) ?? null;
		const isSourceMode = language === project.defaultLanguage;
		const { canEdit, reviewDecisions } = cell(item, translation, language, isSourceMode, permissions);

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
