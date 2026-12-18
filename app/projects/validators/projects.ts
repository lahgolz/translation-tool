import vine from '@vinejs/vine';

import { languageCodePattern } from './language_code.ts';
import { projectPictureField } from './project_picture.ts';

export const createProjectValidator = vine.create({
	name: vine.string().trim().minLength(2).maxLength(120),
	languages: vine.array(vine.string().trim().regex(languageCodePattern)).minLength(1),
	defaultLanguage: vine
		.string()
		.trim()
		.regex(languageCodePattern)
		.in((field) => field.parent.languages ?? []),
	picture: projectPictureField().optional(),
});

export const updateProjectValidator = vine.create({
	name: vine.string().trim().minLength(2).maxLength(120),
});
