import { BaseTransformer } from '@adonisjs/core/transformers';

import type { RoleWithPermissions } from '../services/role_service.ts';
import PermissionTransformer from './permission_transformer.ts';

export default class RoleTransformer extends BaseTransformer<RoleWithPermissions> {
	toObject() {
		return {
			...this.pick(this.resource.role, ['id', 'slug', 'title', 'description', 'isSystem', 'createdAt', 'updatedAt']),
			permissions: PermissionTransformer.transform(this.resource.permissions),
		};
	}
}
