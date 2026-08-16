import { BaseTransformer } from '@adonisjs/core/transformers';

import type Role from '#permissions/models/role';

import { LANGUAGE_SCOPED_ROLES } from '../services/permission_resolver.ts';

export default class AssignableRoleTransformer extends BaseTransformer<Role> {
	toObject() {
		return {
			...this.pick(this.resource, ['id', 'slug', 'title', 'description', 'isSystem']),
			isLanguageScoped: this.resource.slug ? LANGUAGE_SCOPED_ROLES.includes(this.resource.slug) : false,
		};
	}
}
