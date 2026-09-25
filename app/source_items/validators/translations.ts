import vine from '@vinejs/vine';

export const indexTranslationsValidator = vine.create({
	languages: vine.string().trim().optional(),
	state: vine.enum(['active', 'archived', 'trashed'] as const).optional(),
});

export const updateTranslationValidator = vine.create({
	text: vine.string().maxLength(100_000).nullable(),
});

export const updateSourceTextValidator = vine.create({
	text: vine.string().trim().minLength(1).maxLength(100_000),
	minorChange: vine.boolean().optional(),
});

export const reviewTranslationValidator = vine.create({
	reason: vine.string().trim().maxLength(500).optional(),
});
