import { BaseSchema } from '@adonisjs/lucid/schema';

export default class CreateDiscussionsTables extends BaseSchema {
	async up() {
		this.schema.createTable('discussion_threads', (table) => {
			table.increments('id').notNullable();
			table
				.integer('source_item_id')
				.unsigned()
				.notNullable()
				.references('id')
				.inTable('source_items')
				.onDelete('CASCADE');
			table.string('language_code').nullable();
			table.string('status').notNullable().defaultTo('open');
			table.integer('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.integer('resolved_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.timestamp('resolved_at').nullable();
			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();
			table.check("status in ('open', 'resolved')");
			table.index(['source_item_id', 'language_code', 'status']);
		});

		this.schema.createTable('comments', (table) => {
			table.increments('id').notNullable();
			table
				.integer('thread_id')
				.unsigned()
				.notNullable()
				.references('id')
				.inTable('discussion_threads')
				.onDelete('CASCADE');
			table
				.integer('parent_comment_id')
				.unsigned()
				.nullable()
				.references('id')
				.inTable('comments')
				.onDelete('SET NULL');
			table.text('body').notNullable();
			table.integer('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
			table.timestamp('created_at').notNullable();
			table.timestamp('updated_at').nullable();
			table.index(['thread_id', 'id']);
		});
	}

	async down() {
		this.schema.dropTable('comments');
		this.schema.dropTable('discussion_threads');
	}
}
