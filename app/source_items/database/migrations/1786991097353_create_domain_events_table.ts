import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateDomainEventsTable extends BaseSchema {
	protected tableName = 'domain_events';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table.integer('project_id').unsigned().nullable().references('id').inTable('projects').onDelete('CASCADE');
			table.integer('actor_id').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.string('event_type').notNullable();
			table.string('entity_type').notNullable();
			table.integer('entity_id').unsigned().notNullable();
			table.text('summary').notNullable();
			table.json('metadata').notNullable().defaultTo('{}');

			table.timestamp('created_at').notNullable();

			table.index(['project_id']);
			table.index(['entity_type', 'entity_id']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
