import vine from '@vinejs/vine';

import { languageCodePattern } from '#projects/validators/language_code';

const body = () => vine.string().trim().minLength(1).maxLength(10_000);
const language = () => vine.string().trim().regex(languageCodePattern);

export const discussionScopeValidator = vine.create({ languageCode: language() });
export const createDiscussionValidator = vine.create({ languageCode: language(), body: body() });
export const replyValidator = vine.create({
	body: body(),
	parentCommentId: vine.number().withoutDecimals().positive().optional(),
});
