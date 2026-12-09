import type Project from '#projects/models/project';

import SourceItem from '../models/source_item.ts';
import type { SourceItemLifecycleState } from '../types.ts';

export class SourceItemQuery {
	languageCodes(project: Project, requested?: string) {
		const projectLanguageCodes = project.languages.map((language) => language.languageCode);
		const requestedCodes = [
			...new Set(
				(requested ?? '')
					.split(',')
					.map((code) => code.trim())
					.filter(Boolean),
			),
		].filter((code) => projectLanguageCodes.includes(code));

		return requestedCodes.length > 0 ? requestedCodes : projectLanguageCodes;
	}

	async findKey(project: Project, id: string | number) {
		return SourceItem.query().where('projectId', project.id).where('type', 'key').where('id', id).firstOrFail();
	}

	async findEditorKey(project: Project, id: string | number, languages: string[]) {
		return this.editorKeys(project, undefined, languages).where('id', id).firstOrFail();
	}

	editorKeys(project: Project, state: SourceItemLifecycleState | undefined, languageCodes: string[]) {
		const languages = [...new Set([project.defaultLanguage, ...languageCodes])];

		return SourceItem.query()
			.where('projectId', project.id)
			.where('type', 'key')
			.if(!!state, (query) => query.where('lifecycleState', state ?? 'active'))
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', languages));
	}
}

export default SourceItemQuery;
