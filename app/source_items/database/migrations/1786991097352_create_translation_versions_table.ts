import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateTranslationVersionsTable extends BaseSchema {
	protected tableName = 'translation_versions';

	async up() {
		this.schema.createTable(this.tableName, (table) => {
			table.increments('id').notNullable();
			table
				.integer('translation_id')
				.unsigned()
				.notNullable()
				.references('id')
				.inTable('translations')
				.onDelete('CASCADE');
			table.integer('version_number').unsigned().notNullable();
			table.text('text_before').nullable();
			table.text('text_after').notNullable();
			table.string('state_before').nullable();
			table.string('state_after').notNullable();
			table.integer('changed_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.string('change_source').notNullable();
			table.text('reason').nullable();

			table.timestamp('created_at').notNullable();

			table.index(['translation_id']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
