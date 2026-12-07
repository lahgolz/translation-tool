import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateKeyMetadataTable extends BaseSchema {
	protected tableName = 'key_metadata';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table
				.integer('source_item_id')
				.unsigned()
				.notNullable()
				.unique()
				.references('id')
				.inTable('source_items')
				.onDelete('CASCADE');
			table.integer('project_id').unsigned().notNullable().references('id').inTable('projects').onDelete('CASCADE');
			table.string('key_name').notNullable();
			table.string('namespace').notNullable().defaultTo('');
			table.text('description').nullable();
			table.json('tags').notNullable().defaultTo('[]');
			table.integer('character_limit').unsigned().nullable();
			table.timestamp('archived_at').nullable();
			table.integer('archived_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.text('archive_reason').nullable();
			table
				.integer('superseded_by_source_item_id')
				.unsigned()
				.nullable()
				.references('id')
				.inTable('source_items')
				.onDelete('SET NULL');
			table.timestamp('last_exported_at').nullable();

			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.unique(['project_id', 'namespace', 'key_name']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
