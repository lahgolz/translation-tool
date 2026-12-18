import { BaseSchema } from '@adonisjs/lucid/schema';

const INDEX_NAME = 'translation_versions_translation_id_version_number_unique';

export default class MakeTranslationVersionsUnique extends BaseSchema {
	async up() {
		this.schema.raw(`CREATE UNIQUE INDEX ${INDEX_NAME} ON translation_versions (translation_id, version_number)`);
	}

	async down() {
		this.schema.raw(`DROP INDEX ${INDEX_NAME}`);
	}
}
