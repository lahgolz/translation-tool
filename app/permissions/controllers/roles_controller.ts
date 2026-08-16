import type { HttpContext } from '@adonisjs/core/http';
import { Permission } from '@holoyan/adonisjs-permissions';

import Role from '../models/role.ts';
import roleService from '../services/role_service.ts';
import PermissionTransformer from '../transformers/permission_transformer.ts';
import { createRoleValidator } from '../validators/roles.ts';

export default class RolesController {
	async create({ inertia }: HttpContext) {
		const permissions = await Permission.query().orderBy('slug', 'asc');

		return inertia.modal(
			'admin/roles/create',
			{ permissions: PermissionTransformer.transform(permissions) },
			{ route: 'admin.index' },
		);
	}

	async store({ request, response, session }: HttpContext) {
		const data = await request.validateUsing(createRoleValidator);

		await roleService.createRole({
			name: data.name,
			description: data.description ?? null,
			permissions: data.permissions,
		});

		session.flash('success', 'Role created');

		return response.redirect().toRoute('admin.index');
	}

	async destroy({ params, response, session }: HttpContext) {
		const role = await Role.findByOrFail('slug', params.slug);

		if (role.isSystem) {
			return response.abort({ message: 'Default roles cannot be deleted' }, 403);
		}

		await roleService.deleteRole(role);

		session.flash('success', 'Role deleted');

		return response.redirect().toRoute('admin.index');
	}
}
