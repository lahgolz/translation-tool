import database from '@adonisjs/lucid/services/db';

import type Project from '#projects/models/project';

import KeyMetadata from '../models/key_metadata.ts';

export interface ExportEntry {
	namespace: string;
	keyName: string;
	languageCode: string;
	text: string;
}

export class ExportQuery {
	async namespaces(project: Project) {
		return KeyMetadata.query()
			.where('projectId', project.id)
			.whereHas('sourceItem', (query) => query.where('type', 'key').where('lifecycleState', 'active'))
			.select('namespace')
			.distinct()
			.orderBy('namespace');
	}

	async entries(project: Project, selection: { namespaces: string[]; languages: string[]; states: string[] }) {
		const entries: ExportEntry[] = await database
			.from('translations')
			.join('source_items', 'source_items.id', 'translations.source_item_id')
			.join('key_metadata', 'key_metadata.source_item_id', 'source_items.id')
			.where('source_items.project_id', project.id)
			.where('key_metadata.project_id', project.id)
			.where('source_items.type', 'key')
			.where('source_items.lifecycle_state', 'active')
			.whereIn('key_metadata.namespace', selection.namespaces)
			.whereIn('translations.language_code', selection.languages)
			.whereIn('translations.state', selection.states)
			.select({
				namespace: 'key_metadata.namespace',
				keyName: 'key_metadata.key_name',
				languageCode: 'translations.language_code',
				text: 'translations.text',
			});

		return entries;
	}
}
