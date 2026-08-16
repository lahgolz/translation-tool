import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateInvitationLanguagesTable extends BaseSchema {
	protected tableName = 'invitation_languages';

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
			table.string('language_code').notNullable();

			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();

			table.unique(['invitation_id', 'language_code']);
		});
	}

	async down() {
		this.schema.dropTable(this.tableName);
	}
}
