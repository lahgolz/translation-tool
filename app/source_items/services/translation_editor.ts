import { inject } from '@adonisjs/core';
import { Exception } from '@adonisjs/core/exceptions';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type { EditorLocation } from '../editor_location.ts';
import type SourceItem from '../models/source_item.ts';
import type Translation from '../models/translation.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { canEditSourceItem, canRestoreSourceItem } from '../source_item_lifecycle.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import TranslationTransformer from '../transformers/translation_transformer.ts';
import { availableReviewDecisions, type ReviewDecision } from '../translation_review.ts';

const PAGE_SIZE = 50;
const HTTP_NOT_FOUND = 404;

export type EditorCell = {
	text: string;
	state: string | null;
	canEdit: boolean;
	reviewDecisions: ReviewDecision[];
};

export type EditorRowAction = 'trash' | 'restore' | null;
type EditorPermissions = Awaited<ReturnType<KeyPolicy['indexPermissions']>>;

function cell(
	item: SourceItem,
	translation: Translation | null,
	language: string,
	isSource: boolean,
	permissions: EditorPermissions,
): EditorCell {
	const isActive = canEditSourceItem(item.lifecycleState);
	const canEdit =
		isActive &&
		(isSource ? permissions.canEditSource : (permissions.editableLanguageCodes?.includes(language) ?? true));
	const reviewDecisions =
		isActive && translation
			? availableReviewDecisions(translation).filter((decision) => {
					const allowed =
						decision === 'approve' ? permissions.approvableLanguageCodes : permissions.reviewableLanguageCodes;

					return allowed?.includes(language) ?? true;
				})
			: [];

	return { text: translation?.text ?? '', state: translation?.state ?? null, canEdit, reviewDecisions };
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
			this.policy.indexPermissions(user, project),
		]);
		const visible = items.slice(0, PAGE_SIZE);

		return {
			data: visible.map((item) => new KeyTranslationsTransformer(row(item, project, location, permissions)).toObject()),
			nextCursor: items.length > PAGE_SIZE ? (visible.at(-1)?.id ?? null) : null,
		};
	}

	async changedKey(project: Project, user: User, location: EditorLocation, id: number) {
		const item = await this.query.editorKeys(project, location.state, location.languageCodes).where('id', id).first();

		if (!item) {
			return { id, row: null };
		}

		const permissions = await this.policy.indexPermissions(user, project);

		return { id, row: new KeyTranslationsTransformer(row(item, project, location, permissions)).toObject() };
	}

	async key(project: Project, id: string | number) {
		const item = await this.query.findEditorKey(project, id, []);
		const source = item.translations.find(({ languageCode }) => languageCode === project.defaultLanguage) ?? null;

		return { item, keyItem: KeyTransformer.transform({ item, source }) };
	}

	async translation(project: Project, user: User, id: string | number, language: string) {
		if (project.languages.every(({ languageCode }) => languageCode !== language)) {
			throw new Exception('This language is not enabled for the project.', { status: HTTP_NOT_FOUND });
		}

		const [item, permissions] = await Promise.all([
			this.query.findEditorKey(project, id, [language]),
			this.policy.indexPermissions(user, project),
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
			readOnly: !canEditSourceItem(item.lifecycleState),
			canEdit,
			reviewDecisions,
		};
	}
}
