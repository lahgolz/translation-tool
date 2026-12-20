import { BaseSeeder } from '@adonisjs/lucid/seeders';

import { reconcilePermissionCatalogue } from '#permissions/services/reconcile_permission_catalogue';

export default class CreateDefaultRolesSeeder extends BaseSeeder {
	async run() {
		await reconcilePermissionCatalogue();
	}
}
