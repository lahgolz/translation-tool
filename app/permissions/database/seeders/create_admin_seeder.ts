import { BaseSeeder } from '@adonisjs/lucid/seeders';
import { Acl } from '@holoyan/adonisjs-permissions';

import { ADMIN_ROLE } from '#permissions/lib/catalogue';
import Role from '#permissions/models/role';
import { DEFAULT_SCOPE, lockRoleCatalogue } from '#permissions/services/role_writes';
import env from '#start/env';
import User from '#users/models/user';

export default class CreateAdminSeeder extends BaseSeeder {
	async run() {
		await this.client.transaction(async (client) => {
			await lockRoleCatalogue(client);

			const role = await Role.firstOrCreate(
				{ slug: ADMIN_ROLE.slug, scope: DEFAULT_SCOPE },
				{ title: ADMIN_ROLE.title, description: ADMIN_ROLE.description, isSystem: true },
				{ client },
			);

			if (!role.isSystem) {
				throw new Error('The built-in Admin role conflicts with an existing role.');
			}

			const email = env.get('DEFAULT_ADMIN_EMAIL');
			const existing = await User.findBy('email', email, { client });

			if (existing) {
				if (!(await Acl.model(existing).withQueryOptions({ client }).hasRole(ADMIN_ROLE.slug))) {
					throw new Error('The default Admin email belongs to an existing account without the Admin role.');
				}

				return;
			}

			const admin = await User.create(
				{ email, password: env.get('DEFAULT_ADMIN_PASSWORD'), name: 'Admin' },
				{ client },
			);

			await Acl.model(admin).withQueryOptions({ client }).assignRole(ADMIN_ROLE.slug);
		});
	}
}
