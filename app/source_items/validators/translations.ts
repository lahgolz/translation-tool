import vine from '@vinejs/vine';

export const indexTranslationsValidator = vine.create({
	languages: vine.string().trim().optional(),
	state: vine.enum(['active', 'archived', 'trashed'] as const).optional(),
});
