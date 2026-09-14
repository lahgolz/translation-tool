import vine from '@vinejs/vine';

import { uniqueKeyNameRule } from './unique_key_name.ts';

export const createKeyValidator = vine.withMetaData<{ projectId: number }>().create({
	namespace: vine.string().trim().maxLength(120).optional().nullable(),
	keyName: vine.string().trim().minLength(1).maxLength(200).use(uniqueKeyNameRule()),
	sourceText: vine.string().trim().minLength(1),
	description: vine.string().trim().maxLength(2000).optional().nullable(),
	tags: vine.string().trim().maxLength(600).optional().nullable(),
	characterLimit: vine.number().positive().max(10_000).optional().nullable(),
});

export const updateKeyValidator = vine.withMetaData<{ projectId: number; ignoreSourceItemId: number }>().create({
	namespace: vine.string().trim().maxLength(120).optional().nullable(),
	keyName: vine.string().trim().minLength(1).maxLength(200).use(uniqueKeyNameRule()),
	sourceText: vine.string().trim().minLength(1).optional(),
	description: vine.string().trim().maxLength(2000).optional().nullable(),
	tags: vine.string().trim().maxLength(600).optional().nullable(),
	characterLimit: vine.number().positive().max(10_000).optional().nullable(),
	minorChange: vine.boolean().optional(),
});

export const archiveKeyValidator = vine.create({
	reason: vine.string().trim().minLength(3).maxLength(500),
});
