import { BaseTransformer } from '@adonisjs/core/transformers';

import PermissionTransformer from '#permissions/transformers/permission_transformer';
import UserTransformer from '#users/transformers/user_transformer';

import type Membership from '../models/membership.ts';

export default class MembershipTransformer extends BaseTransformer<Membership> {
	toObject() {
		return {
			...this.pick(this.resource, ['id', 'projectId', 'createdAt']),
			isGlobal: this.resource.isGlobal,
			user: UserTransformer.transform(this.resource.user),
			role: this.resource.role ? this.pick(this.resource.role, ['id', 'slug', 'title']) : null,
			permissions: PermissionTransformer.transform(this.resource.permissions),
			languages: this.resource.languages.map((language) => language.languageCode),
		};
	}
}
