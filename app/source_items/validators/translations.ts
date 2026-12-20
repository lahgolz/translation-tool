import vine from '@vinejs/vine';
import type { Infer } from '@vinejs/vine/types';

import { languageCodePattern } from '#projects/validators/language_code';

import { decodeEditorKeyPosition } from '../lib/key_order.ts';
import { TRANSLATION_TEXT_LIMIT } from '../lib/source_text.ts';
import { TRANSLATION_STATES } from '../lib/types.ts';

export const indexTranslationsValidator = vine.create({
	languages: vine.string().trim().optional(),
	state: vine.enum(['active', 'archived', 'trashed'] as const).optional(),
	q: vine.string().trim().maxLength(500).optional(),
	translationState: vine.enum(TRANSLATION_STATES).optional(),
	discussion: vine.enum(['open', 'any'] as const).optional(),
	namespace: vine.string().trim().maxLength(255).optional(),
	tags: vine.string().trim().maxLength(600).optional(),
});

export type TranslationFilters = Infer<typeof indexTranslationsValidator>;

export const editorCursorValidator = vine.create({
	before: vine
		.object({ namespace: vine.string().maxLength(255), keyName: vine.string().minLength(1).maxLength(255) })
		.parse((value) => (typeof value === 'string' ? (decodeEditorKeyPosition(value) ?? value) : value))
		.optional(),
	editorContext: vine.string().optional(),
});

export const editorSourceValidator = vine.create({
	expectedDefaultLanguage: vine.string().trim().regex(languageCodePattern).optional(),
});

export const editorVersionValidator = vine.create({
	expectedDefaultLanguage: vine.string().trim().regex(languageCodePattern).optional(),
	expectedValue: vine.string().maxLength(48).optional(),
	expectedSource: vine.string().maxLength(64).optional(),
});

export const updateTranslationValidator = vine.create({
	text: vine.string().maxLength(TRANSLATION_TEXT_LIMIT).nullable(),
	confirmUnchanged: vine.boolean().optional(),
});

export const updateSourceTextValidator = vine.create({
	text: vine.string().trim().minLength(1).maxLength(TRANSLATION_TEXT_LIMIT),
	minorChange: vine.boolean().optional(),
});

export const reviewTranslationValidator = vine.create({
	reason: vine.string().trim().maxLength(500).optional(),
});
