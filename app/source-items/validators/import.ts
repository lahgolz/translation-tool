import vine from '@vinejs/vine';

export const importUploadValidator = vine.create({
	files: vine.array(vine.file({ size: '10mb' })).minLength(1),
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
	mappings: vine.array(mapping).maxLength(100).optional(),
	decisions: vine.array(decision).maxLength(10_000).optional(),
});
