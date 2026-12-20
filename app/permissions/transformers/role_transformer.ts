import { BaseTransformer } from '@adonisjs/core/transformers';

import { isProtectedRole } from '../lib/catalogue.ts';
import type { RoleWithPermissions } from '../services/role_service.ts';
import PermissionTransformer from './permission_transformer.ts';

export default class RoleTransformer extends BaseTransformer<RoleWithPermissions> {
	toObject() {
		return {
			...this.pick(this.resource.role, ['id', 'slug', 'title', 'description', 'isSystem', 'createdAt', 'updatedAt']),
			canDelete: !isProtectedRole(this.resource.role),
			permissions: PermissionTransformer.transform(this.resource.permissions),
		};
	}
}
