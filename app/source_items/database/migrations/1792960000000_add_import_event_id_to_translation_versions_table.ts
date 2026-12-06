import { BaseSchema } from '@adonisjs/lucid/schema';

export default class AddImportEventIdToTranslationVersionsTable extends BaseSchema {
	protected tableName = 'translation_versions';

	async up() {
		this.schema.alterTable(this.tableName, (table) => {
			table
				.integer('import_event_id')
				.unsigned()
				.nullable()
				.references('id')
				.inTable('domain_events')
				.onDelete('SET NULL');

			table.index(['import_event_id']);
		});
	}

	async down() {
		this.schema.alterTable(this.tableName, (table) => {
			table.dropIndex(['import_event_id']);
			table.dropForeign(['import_event_id']);
			table.dropColumn('import_event_id');
		});
	}
}
