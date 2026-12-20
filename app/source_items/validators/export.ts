import vine from '@vinejs/vine';

import { EXPORT_FORMAT_VALUES } from '../lib/translation_file_format.ts';
import { TRANSLATION_STATES } from '../lib/types.ts';

export const exportTranslationsValidator = vine.create({
	languages: vine.array(vine.string()).minLength(1),
	states: vine.array(vine.enum(TRANSLATION_STATES)).minLength(1),
	namespaces: vine.array(vine.string().nullable()).minLength(1),
	format: vine.enum(EXPORT_FORMAT_VALUES),
});
