import vine from '@vinejs/vine';

import { languageCodePattern } from '#projects/validators/language_code';

const grantFields = {
	mode: vine.enum(['role', 'permissions']),
	roleId: vine.number().positive().optional().requiredWhen('mode', '=', 'role'),
	permissions: vine.array(vine.string().trim()).minLength(1).optional().requiredWhen('mode', '=', 'permissions'),
	languages: vine.array(vine.string().trim().regex(languageCodePattern)).optional(),
};

export const inviteMemberValidator = vine.create({
	email: vine.string().trim().email().normalizeEmail(),
	delivery: vine.enum(['email', 'link']),
	...grantFields,
});

export const updateMembershipValidator = vine.create({
	...grantFields,
	permissions: vine.array(vine.string().trim()).optional(),
});

export const registerForInvitationValidator = vine.create({
	name: vine.string().trim().minLength(2).maxLength(120),
	password: vine.string().minLength(8).confirmed(),
});

export const loginForInvitationValidator = vine.create({
	password: vine.string(),
});
