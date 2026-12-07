import vine from '@vinejs/vine';

export const exportTranslationsValidator = vine.create({
	languages: vine.array(vine.string()).minLength(1),
	states: vine
		.array(vine.enum(['untranslated', 'translated', 'reviewed', 'approved', 'outdated'] as const))
		.minLength(1),
	namespaces: vine.array(vine.string().nullable()).minLength(1),
	format: vine.enum(['flat-json', 'structured-json', 'flat-yaml', 'structured-yaml'] as const),
});
