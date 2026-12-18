import vine from '@vinejs/vine';

import { IMPORT_LIMITS } from '../lib/import_files.ts';

export const importUploadValidator = vine.create({
	files: vine
		.array(vine.file({ size: IMPORT_LIMITS.uploadBytes }))
		.minLength(1)
		.maxLength(IMPORT_LIMITS.files),
	settings: vine.string(),
	token: vine.string().optional(),
});

const mapping = vine.object({
	file: vine.string(),
	language: vine.string().nullable(),
	namespace: vine.string().nullable().optional(),
});
const decision = vine.object({ entry: vine.string(), decision: vine.enum(['skip', 'overwrite'] as const) });

export const importSettingsValidator = vine.create({
	mode: vine.enum(['create_only', 'update_existing', 'upsert'] as const),
	mappings: vine.array(mapping).maxLength(IMPORT_LIMITS.files).optional(),
	decisions: vine.array(decision).maxLength(IMPORT_LIMITS.entries).optional(),
	reviewToken: vine.string().optional(),
});
