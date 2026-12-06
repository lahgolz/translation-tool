import vine from '@vinejs/vine';

export const importUploadValidator = vine.create({
	files: vine.array(vine.file({ size: '10mb' })).minLength(1),
	settings: vine.string(),
	token: vine.string().optional(),
});

/**
 * Settings travel as one JSON field so large decision lists don't hit multipart
 * field limits.
 */
export const importSettingsValidator = vine.create({
	mode: vine.enum(['create_only', 'update_existing', 'upsert'] as const),
	mappings: vine
		.array(
			vine.object({
				file: vine.string(),
				language: vine.string().nullable(),
				namespace: vine.string().nullable().optional(),
			}),
		)
		.maxLength(100)
		.optional(),
	decisions: vine
		.array(vine.object({ entry: vine.string(), decision: vine.enum(['skip', 'overwrite'] as const) }))
		.maxLength(10_000)
		.optional(),
});
