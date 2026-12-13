import database from '@adonisjs/lucid/services/db';
import { Permission } from '@holoyan/adonisjs-permissions';

import { ADMIN_ROLE, DEFAULT_ROLES, PERMISSION_DEFINITIONS } from '../lib/catalogue.ts';
import Role from '../models/role.ts';
import { DEFAULT_SCOPE, lockRoleCatalogue, syncRolePermissions } from './role_writes.ts';

const DUPLICATE_CHECK_LIMIT = 2;

export async function reconcilePermissionCatalogue() {
	await database.transaction(async (transaction) => {
		await lockRoleCatalogue(transaction);

		const ids = new Map<string, number>();

		for (const { slug, title } of PERMISSION_DEFINITIONS) {
			const identity = { slug, scope: DEFAULT_SCOPE, entityType: '*', entityId: null, allowed: true };
			const matches = await Permission.query({ client: transaction }).where(identity).limit(DUPLICATE_CHECK_LIMIT);

			if (matches.length > 1) {
				throw new Error(`The built-in permission "${slug}" has duplicate records.`);
			}

			const permission = matches.at(0) ?? new Permission().merge(identity);

			permission.useTransaction(transaction);

			permission.title = title;

			await permission.save();

			ids.set(slug, Number(permission.id));
		}

		for (const definition of [...DEFAULT_ROLES, ADMIN_ROLE]) {
			const identity = { slug: definition.slug, scope: DEFAULT_SCOPE };
			const matches = await Role.query({ client: transaction })
				.where(identity)
				.limit(DUPLICATE_CHECK_LIMIT)
				.forUpdate();
			const existing = matches.at(0);

			if (matches.length > 1 || (existing && !existing.isSystem)) {
				throw new Error(`The built-in role "${definition.slug}" conflicts with an existing role.`);
			}

			const role = existing ?? new Role().merge({ ...identity, isSystem: true });

			role.useTransaction(transaction);
			role.merge({ title: definition.title, description: definition.description });
			await role.save();

			if (!('permissions' in definition)) {
				continue;
			}

			const permissionIds = definition.permissions.map((slug) => {
				const id = ids.get(slug);

				if (id === undefined) {
					throw new Error(`The built-in permission "${slug}" is missing.`);
				}

				return id;
			});

			await syncRolePermissions(role, permissionIds, transaction);
		}
	});
}
