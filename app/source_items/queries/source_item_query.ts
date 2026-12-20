import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import type Project from '#projects/models/project';

import type { EditorLocation } from '../lib/editor_location.ts';
import type { EditorKeyPosition } from '../lib/key_order.ts';
import type { SourceItemLifecycleState } from '../lib/types.ts';
import SourceItem from '../models/source_item.ts';

function searchPattern(text: string) {
	return `%${text.replaceAll(/[!%_]/g, '!$&')}%`;
}

const COMMON_SEARCH = `(
	lower(key_metadata.key_name) like lower(?) escape '!'
	or lower(key_metadata.description) like lower(?) escape '!'
	or exists (select 1 from translations as source
		where source.source_item_id = source_items.id and source.language_code = ?
		and lower(source.text) like lower(?) escape '!')
)`;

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
		return this.scopedKeys(project, undefined, client)
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', [project.defaultLanguage, ...languages]))
			.where('id', id)
			.firstOrFail();
	}

	editorKeys(project: Project, location: EditorLocation) {
		return this.filteredKeys(project, location)
			.select('source_items.*')
			.preload('keyMetadata')
			.preload('translations', (query) =>
				query.whereIn('languageCode', [project.defaultLanguage, ...location.languageCodes]),
			);
	}

	async editorCount(project: Project, location: EditorLocation) {
		const count = await this.filteredKeys(project, location)
			.count('* as total')
			.pojo<{ total: string | number }>()
			.first();

		return Number(count?.total ?? 0);
	}

	async filterOptions(project: Project, state: SourceItemLifecycleState) {
		const tagsQuery = this.metadataKeys(project, state);
		const isPostgres = tagsQuery.client.dialect.name === 'postgres';
		const [namespaces, tags] = await Promise.all([
			this.metadataKeys(project, state)
				.distinct('key_metadata.namespace')
				.orderBy('key_metadata.namespace')
				.pojo<{ namespace: string }>(),
			tagsQuery
				.joinRaw(
					isPostgres
						? 'cross join json_array_elements_text(key_metadata.tags) as tag(value)'
						: 'cross join json_each(key_metadata.tags) as tag',
				)
				.distinct('tag.value')
				.orderBy('tag.value')
				.pojo<{ value: string }>(),
		]);

		return { namespaces: namespaces.map(({ namespace }) => namespace), tags: tags.map(({ value }) => value) };
	}

	editorPage({
		project,
		location,
		limit,
		before,
	}: {
		project: Project;
		location: EditorLocation;
		limit: number;
		before?: EditorKeyPosition;
	}) {
		const query = this.editorKeys(project, location);
		const collation = query.client.dialect.name === 'postgres' ? '"C"' : 'BINARY';
		const namespace = `key_metadata.namespace COLLATE ${collation}`;
		const keyName = `key_metadata.key_name COLLATE ${collation}`;

		if (before) {
			query.whereRaw(`(${namespace}, ${keyName}) > (?, ?)`, [before.namespace, before.keyName]);
		}

		return query
			.select('key_metadata.namespace as editor_namespace', 'key_metadata.key_name as editor_key_name')
			.orderByRaw(`${namespace} ASC, ${keyName} ASC`)
			.limit(limit);
	}

	private scopedKeys(project: Project, state?: SourceItemLifecycleState, client?: QueryClientContract) {
		return SourceItem.query({ client })
			.where('source_items.project_id', project.id)
			.where('source_items.type', 'key')
			.if(!!state, (query) => query.where('source_items.lifecycle_state', state ?? 'active'));
	}

	private metadataKeys(project: Project, state: SourceItemLifecycleState) {
		return this.scopedKeys(project, state).join('key_metadata', 'key_metadata.source_item_id', 'source_items.id');
	}

	private filteredKeys(project: Project, location: EditorLocation) {
		const { filters, languageCodes } = location;
		const query = this.metadataKeys(project, location.state);
		const isPostgres = query.client.dialect.name === 'postgres';

		if (filters.namespace !== undefined) {
			query.where('key_metadata.namespace', filters.namespace);
		}

		const tags = filters.tags?.split(',') ?? [];

		for (const tag of tags) {
			query.whereRaw(
				isPostgres
					? 'key_metadata.tags::jsonb @> ?::jsonb'
					: 'exists (select 1 from json_each(key_metadata.tags) where value = ?)',
				[isPostgres ? JSON.stringify([tag]) : tag],
			);
		}

		if (filters.discussion) {
			query.whereExists((threads) => {
				threads
					.from('discussion_threads')
					.whereColumn('discussion_threads.source_item_id', 'source_items.id')
					.whereNotNull('discussion_threads.language_code')
					.where((scope) => scope.whereNull('language_code').orWhereIn('language_code', languageCodes))
					.if(filters.discussion === 'open', (open) => open.where('status', 'open'));
			});
		}

		const pattern = filters.q ? searchPattern(filters.q) : null;
		const commonBindings = pattern ? [pattern, pattern, project.defaultLanguage, pattern] : [];
		const targets = languageCodes.filter((code) => code !== project.defaultLanguage);
		const { translationState } = filters;

		if (translationState) {
			query.whereExists((target) => {
				target
					.from('project_languages')
					.leftJoin('translations', (join) => {
						join
							.on('translations.language_code', 'project_languages.language_code')
							.andOn('translations.source_item_id', 'source_items.id');
					})
					.where('project_languages.project_id', project.id)
					.whereIn('project_languages.language_code', targets)
					.whereRaw("coalesce(translations.state, 'untranslated') = ?", [translationState]);

				if (pattern) {
					target.whereRaw(`(${COMMON_SEARCH} or lower(translations.text) like lower(?) escape '!')`, [
						...commonBindings,
						pattern,
					]);
				}
			});
		} else if (pattern) {
			query.where((matches) => {
				matches.whereRaw(COMMON_SEARCH, commonBindings).orWhereExists((target) => {
					target
						.from('translations')
						.whereColumn('translations.source_item_id', 'source_items.id')
						.whereIn('translations.language_code', targets)
						.whereRaw("lower(translations.text) like lower(?) escape '!'", [pattern]);
				});
			});
		}

		return query;
	}
}

export default SourceItemQuery;
