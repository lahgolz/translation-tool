import { BaseTransformer } from '@adonisjs/core/transformers';

import type Role from '#permissions/models/role';

export default class AssignableRoleTransformer extends BaseTransformer<{
	role: Role;
	allowedLanguages: string[] | null;
}> {
	toObject() {
		const { role, allowedLanguages } = this.resource;

		return {
			...this.pick(role, ['id', 'slug', 'title', 'description', 'isSystem']),
			isLanguageScoped: allowedLanguages !== null,
			allowedLanguages,
		};
	}
}
