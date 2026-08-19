import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateSourceItemsTable extends BaseSchema {
	protected tableName = 'source_items';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table.integer('project_id').unsigned().notNullable().references('id').inTable('projects').onDelete('CASCADE');
			table.string('type').notNullable().defaultTo('key');
			table.string('lifecycle_state').notNullable().defaultTo('active');
			table.text('context').nullable();
			table.integer('created_by').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');

			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.index(['project_id']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
