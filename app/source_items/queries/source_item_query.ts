import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import type Project from '#projects/models/project';

import type { EditorKeyPosition } from '../lib/key_order.ts';
import type { SourceItemLifecycleState } from '../lib/types.ts';
import SourceItem from '../models/source_item.ts';

export class SourceItemQuery {
	async findKey(project: Project, id: string | number) {
		return SourceItem.query().where('projectId', project.id).where('type', 'key').where('id', id).firstOrFail();
	}

	async findEditorKey({
		project,
		id,
		languages,
		client,
	}: {
		project: Project;
		id: string | number;
		languages: string[];
		client?: QueryClientContract;
	}) {
		return this.editorKeys({ project, state: undefined, languageCodes: languages, client })
			.where('id', id)
			.firstOrFail();
	}

	editorKeys({
		project,
		state,
		languageCodes,
		client,
	}: {
		project: Project;
		state: SourceItemLifecycleState | undefined;
		languageCodes: string[];
		client?: QueryClientContract;
	}) {
		const languages = [...new Set([project.defaultLanguage, ...languageCodes])];

		return SourceItem.query({ client })
			.where('source_items.project_id', project.id)
			.where('type', 'key')
			.if(!!state, (query) => query.where('lifecycleState', state ?? 'active'))
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', languages));
	}

	editorPage({
		project,
		state,
		languages,
		limit,
		before,
	}: {
		project: Project;
		state: SourceItemLifecycleState;
		languages: string[];
		limit: number;
		before?: EditorKeyPosition;
	}) {
		const query = this.editorKeys({ project, state, languageCodes: languages });
		const collation = query.client.dialect.name === 'postgres' ? '"C"' : 'BINARY';
		const namespace = `key_metadata.namespace COLLATE ${collation}`;
		const keyName = `key_metadata.key_name COLLATE ${collation}`;

		if (before) {
			query.whereRaw(`(${namespace}, ${keyName}) > (?, ?)`, [before.namespace, before.keyName]);
		}

		return query
			.select(
				'source_items.*',
				'key_metadata.namespace as editor_namespace',
				'key_metadata.key_name as editor_key_name',
			)
			.join('key_metadata', 'key_metadata.source_item_id', 'source_items.id')
			.orderByRaw(`${namespace} ASC, ${keyName} ASC`)
			.limit(limit);
	}
}

export default SourceItemQuery;
