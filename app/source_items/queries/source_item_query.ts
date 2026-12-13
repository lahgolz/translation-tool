import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import type Project from '#projects/models/project';

import type { SourceItemLifecycleState } from '../lib/types.ts';
import SourceItem from '../models/source_item.ts';

export class SourceItemQuery {
	async findKey(project: Project, id: string | number) {
		return SourceItem.query().where('projectId', project.id).where('type', 'key').where('id', id).firstOrFail();
	}

	async findEditorKey(project: Project, id: string | number, languages: string[], client?: QueryClientContract) {
		return this.editorKeys(project, undefined, languages, client).where('id', id).firstOrFail();
	}

	editorKeys(
		project: Project,
		state: SourceItemLifecycleState | undefined,
		languageCodes: string[],
		client?: QueryClientContract,
	) {
		const languages = [...new Set([project.defaultLanguage, ...languageCodes])];

		return SourceItem.query({ client })
			.where('projectId', project.id)
			.where('type', 'key')
			.if(!!state, (query) => query.where('lifecycleState', state ?? 'active'))
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', languages));
	}
}

export default SourceItemQuery;
