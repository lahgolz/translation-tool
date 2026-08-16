import config from '@adonisjs/core/services/config';
import { BaseSchema } from '@adonisjs/lucid/schema';

const GLOBAL_MEMBERSHIP_UNIQUE_INDEX = 'memberships_global_user_unique';

export default class CreateMembershipsTable extends BaseSchema {
	protected tableName = 'memberships';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
			table.integer('project_id').unsigned().nullable().references('id').inTable('projects').onDelete('CASCADE');
			table
				.bigint('role_id')
				.unsigned()
				.nullable()
				.references('id')
				.inTable(config.get('permissions.permissionsConfig.tables.roles'))
				.onDelete('SET NULL');

			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.unique(['user_id', 'project_id']);
		});

		this.schema.raw(
			`CREATE UNIQUE INDEX ${GLOBAL_MEMBERSHIP_UNIQUE_INDEX} ON memberships (user_id) WHERE project_id IS NULL`,
		);
	}

	async down() {
		this.schema.raw(`DROP INDEX IF EXISTS ${GLOBAL_MEMBERSHIP_UNIQUE_INDEX}`);
		this.schema.dropTable(this.tableName);
	}
}
