import type Project from '#projects/models/project';

import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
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
		return SourceItem.query()
			.where('projectId', project.id)
			.andWhere('id', id)
			.andWhere('type', 'key')
			.preload('keyMetadata')
			.preload('translations', (query) => query.where('languageCode', project.defaultLanguage))
			.firstOrFail();
	}

	async listKeys(project: Project, state: SourceItemLifecycleState, languageCodes: string[]) {
		return SourceItem.query()
			.where('projectId', project.id)
			.andWhere('type', 'key')
			.andWhere('lifecycleState', state)
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', languageCodes))
			.orderBy('id', 'desc');
	}

	async findTranslation(sourceItemId: number, languageCode: string) {
		return Translation.query().where('sourceItemId', sourceItemId).andWhere('languageCode', languageCode).first();
	}

	async exportNamespaces(project: Project) {
		return KeyMetadata.query()
			.where('projectId', project.id)
			.whereHas('sourceItem', (query) => query.where('type', 'key').where('lifecycleState', 'active'))
			.select('namespace')
			.distinct()
			.orderBy('namespace');
	}

	async exportKeys(project: Project, namespaces: string[], languages: string[]) {
		return SourceItem.query()
			.where('projectId', project.id)
			.where('type', 'key')
			.where('lifecycleState', 'active')
			.whereHas('keyMetadata', (query) => query.whereIn('namespace', namespaces))
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', languages));
	}
}

export default SourceItemQuery;
