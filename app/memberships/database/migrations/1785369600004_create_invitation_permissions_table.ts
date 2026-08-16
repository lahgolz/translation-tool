import config from '@adonisjs/core/services/config';
import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateInvitationPermissionsTable extends BaseSchema {
	protected tableName = 'invitation_permissions';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table
				.integer('invitation_id')
				.unsigned()
				.notNullable()
				.references('id')
				.inTable('invitations')
				.onDelete('CASCADE');
			table
				.bigint('permission_id')
				.unsigned()
				.notNullable()
				.references('id')
				.inTable(config.get('permissions.permissionsConfig.tables.permissions'))
				.onDelete('CASCADE');

			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.unique(['invitation_id', 'permission_id']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
