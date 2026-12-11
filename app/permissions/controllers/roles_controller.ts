import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { RolePolicy } from '../policies/role_policy.ts';
import { RoleQuery } from '../queries/role_query.ts';
import { RoleService } from '../services/role_service.ts';
import PermissionTransformer from '../transformers/permission_transformer.ts';
import { createRoleValidator } from '../validators/roles.ts';

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const SYSTEM_ROLE_MESSAGE = 'Default roles cannot be deleted';

@inject()
export default class RolesController {
	constructor(
		private rolePolicy: RolePolicy,
		private roleQuery: RoleQuery,
		private roleService: RoleService,
	) {}

	async create({ inertia }: HttpContext) {
		const permissions = await this.roleQuery.listPermissions();

		return inertia.modal(
			'admin/roles/create',
			{ permissions: PermissionTransformer.transform(permissions) },
			{ route: 'admin.index' },
		);
	}

	async store({ request, response, session }: HttpContext) {
		const data = await request.validateUsing(createRoleValidator);

		await this.roleService.createRole({
			name: data.name,
			description: data.description ?? null,
			permissions: data.permissions,
		});

		session.flash('success', 'Role created');

		return response.redirect().toRoute('admin.index');
	}

	async destroy({ params, response, session }: HttpContext) {
		const role = await this.roleQuery.findBySlug(params.slug);

		if (!this.rolePolicy.canDelete(role)) {
			return response.abort({ message: SYSTEM_ROLE_MESSAGE }, HTTP_FORBIDDEN);
		}

		const result = await this.roleService.deleteRole(role);

		if (result === 'system') {
			return response.abort({ message: SYSTEM_ROLE_MESSAGE }, HTTP_FORBIDDEN);
		}

		if (result === 'missing') {
			return response.abort({ message: 'Role not found' }, HTTP_NOT_FOUND);
		}

		if (result === 'deleted') {
			session.flash('success', 'Role deleted');
		} else {
			const messages = {
				memberships: 'Reassign or remove members using this role before deleting it.',
				invitations: 'Revoke pending invitations using this role before deleting it.',
			};

			session.flash('error', messages[result]);
		}

		return response.redirect().toRoute('admin.index');
	}
}
