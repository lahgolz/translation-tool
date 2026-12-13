import string from '@adonisjs/core/helpers/string';
import database from '@adonisjs/lucid/services/db';
import { ModelRole, Permission } from '@holoyan/adonisjs-permissions';
import type { PermissionInterface } from '@holoyan/adonisjs-permissions/types';
import { ValidationError } from '@vinejs/vine';
import { DateTime } from 'luxon';

import Invitation from '#memberships/models/invitation';
import Membership from '#memberships/models/membership';

import { ADMIN_ROLE, SYSTEM_ROLE_SLUGS } from '../lib/catalogue.ts';
import Role from '../models/role.ts';
import { rolePermissionsById } from '../queries/role_query.ts';
import { DEFAULT_SCOPE, lockRoleCatalogue, syncRolePermissions } from './role_writes.ts';

export interface RoleWithPermissions {
	role: Role;
	permissions: PermissionInterface[];
}

export class RoleService {
	async listAssignableRoles() {
		const roles = await Role.query()
			.whereNot('slug', ADMIN_ROLE.slug)
			.orderBy('isSystem', 'desc')
			.orderBy('title', 'asc');

		return roles.toSorted((a, b) => {
			if (!a.isSystem || !b.isSystem) {
				return 0;
			}

			return SYSTEM_ROLE_SLUGS.indexOf(a.slug) - SYSTEM_ROLE_SLUGS.indexOf(b.slug);
		});
	}

	async listAssignableRolesWithPermissions(): Promise<RoleWithPermissions[]> {
		const roles = await this.listAssignableRoles();
		const permissions = await rolePermissionsById(roles.map(({ id }) => Number(id)));

		return roles.map((role) => ({ role, permissions: permissions.get(Number(role.id)) ?? [] }));
	}

	async createRole(data: { name: string; description: string | null; permissions: string[] }) {
		return database.transaction(async (transaction) => {
			await lockRoleCatalogue(transaction);

			const permissions = await Permission.query({ client: transaction })
				.where('scope', DEFAULT_SCOPE)
				.where('entityType', '*')
				.whereNull('entityId')
				.where('allowed', true)
				.whereIn('slug', data.permissions)
				.select('id');

			if (permissions.length === 0) {
				throw new ValidationError([
					{ field: 'permissions', message: 'Select at least one valid permission', rule: 'permissions' },
				]);
			}

			const base = string.slug(data.name).toLowerCase() || 'role';
			let slug = base;
			let suffix = 2;

			while (
				SYSTEM_ROLE_SLUGS.includes(slug) ||
				(await Role.query({ client: transaction }).where('slug', slug).first())
			) {
				slug = `${base}-${suffix}`;
				suffix += 1;
			}

			const role = await Role.create(
				{ slug, title: data.name, description: data.description, isSystem: false, scope: DEFAULT_SCOPE },
				{ client: transaction },
			);

			await syncRolePermissions(
				role,
				permissions.map(({ id }) => Number(id)),
				transaction,
			);

			return role;
		});
	}

	async deleteRole(role: Role) {
		return database.transaction(async (transaction) => {
			await lockRoleCatalogue(transaction);

			const locked = await Role.query({ client: transaction }).where('id', role.id).forUpdate().first();

			if (!locked) {
				return 'missing';
			}

			if (locked.isSystem || locked.slug === ADMIN_ROLE.slug) {
				return 'system';
			}

			const membership = await Membership.query({ client: transaction })
				.select('id')
				.where('roleId', locked.id)
				.first();
			const directAssignment = await ModelRole.query({ client: transaction })
				.select('id')
				.where('roleId', locked.id)
				.first();

			if (membership || directAssignment) {
				return 'memberships';
			}

			const pending = await Invitation.query({ client: transaction })
				.select('id')
				.where('roleId', locked.id)
				.whereNull('acceptedAt')
				.where('expiresAt', '>=', DateTime.now().toSQL())
				.first();

			if (pending) {
				return 'invitations';
			}

			await syncRolePermissions(locked, [], transaction);
			await locked.delete();

			return 'deleted';
		});
	}
}

export default RoleService;
