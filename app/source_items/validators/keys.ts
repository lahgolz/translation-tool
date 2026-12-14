import vine from '@vinejs/vine';

import { TRANSLATION_TEXT_LIMIT } from '../lib/source_text.ts';
export const createKeyValidator = vine.create({
	namespace: vine.string().trim().maxLength(120).optional().nullable(),
	keyName: vine.string().trim().minLength(1).maxLength(200),
	sourceText: vine.string().trim().minLength(1).maxLength(TRANSLATION_TEXT_LIMIT),
	description: vine.string().trim().maxLength(2000).optional().nullable(),
	tags: vine.string().trim().maxLength(600).optional().nullable(),
	characterLimit: vine.number().positive().max(10_000).optional().nullable(),
});

export const updateKeyValidator = vine.create({
	namespace: vine.string().trim().maxLength(120).optional().nullable(),
	keyName: vine.string().trim().minLength(1).maxLength(200).optional(),
	sourceText: vine.string().trim().minLength(1).maxLength(TRANSLATION_TEXT_LIMIT).optional(),
	description: vine.string().trim().maxLength(2000).optional().nullable(),
	tags: vine.string().trim().maxLength(600).optional().nullable(),
	characterLimit: vine.number().positive().max(10_000).optional().nullable(),
	minorChange: vine.boolean().optional(),
});

export const archiveKeyValidator = vine.create({
	reason: vine.string().trim().minLength(3).maxLength(500),
});
