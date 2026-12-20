import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateTranslationsTable extends BaseSchema {
	protected tableName = 'translations';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table
				.integer('source_item_id')
				.unsigned()
				.notNullable()
				.references('id')
				.inTable('source_items')
				.onDelete('CASCADE');
			table.string('language_code').notNullable();
			table.text('text').notNullable().defaultTo('');
			table.string('state').notNullable().defaultTo('untranslated');
			table.integer('version_number').unsigned().notNullable().defaultTo(1);
			table.integer('reviewed_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.timestamp('reviewed_at').nullable();
			table.integer('approved_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.timestamp('approved_at').nullable();
			table.integer('last_source_version_seen').unsigned().notNullable().defaultTo(1);
			table.string('last_source_language_seen').nullable();
			table.integer('updated_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');

			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.unique(['source_item_id', 'language_code']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
