import config from '@adonisjs/core/services/config';
import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateInvitationsTable extends BaseSchema {
	protected tableName = 'invitations';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table.string('email').notNullable();
			table.integer('project_id').unsigned().nullable().references('id').inTable('projects').onDelete('CASCADE');
			table
				.bigint('role_id')
				.unsigned()
				.nullable()
				.references('id')
				.inTable(config.get('permissions.permissionsConfig.tables.roles'))
				.onDelete('SET NULL');
			table.string('token', 64).notNullable().unique();
			table.timestamp('expires_at').notNullable();
			table.integer('invited_by_user_id').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');

			table.timestamp('accepted_at').nullable();
			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.index(['email']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
