import database from '@adonisjs/lucid/services/db';
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database';

import type Project from '#projects/models/project';

import { compareText } from '../lib/utils.ts';

type Selection = { namespaces: string[]; languages: string[]; states: string[] };
type DocumentIdentity = { namespace: string; languageCode: string };
export type ExportDocument = DocumentIdentity & { entries: [string, string][] };
export type ExportDocuments = { count: number; isSingleRoot: boolean; files: AsyncIterable<ExportDocument> };

export class ExportQuery {
	async namespaces(project: Project, client = database.connection()): Promise<{ namespace: string }[]> {
		return this.activeKeys(project, client)
			.distinct('key_metadata.namespace as namespace')
			.orderBy('key_metadata.namespace');
	}

	async read<T>(
		project: Project,
		selection: Selection,
		consume: (
			availableNamespaces: { namespace: string }[],
			documents: ExportDocuments,
			transaction: TransactionClientContract,
		) => Promise<T>,
	): Promise<T> {
		const options =
			database.connection().dialect.name === 'postgres' ? { isolationLevel: 'repeatable read' as const } : undefined;

		return database.transaction(async (client) => {
			const namespaces = await this.namespaces(project, client);
			const groups: DocumentIdentity[] = await this.selectedTranslations(project, selection, client).distinct(
				'key_metadata.namespace as namespace',
				'translations.language_code as languageCode',
			);

			return consume(
				namespaces,
				{
					count: groups.length,
					isSingleRoot: groups.length === 1 && groups[0].namespace === '',
					files: this.documents({ project, selection, client, groups }),
				},
				client,
			);
		}, options);
	}

	private activeKeys(project: Project, client: QueryClientContract) {
		return client
			.from('key_metadata')
			.where('key_metadata.project_id', project.id)
			.whereExists((query) => {
				query
					.from('source_items')
					.select('id')
					.whereColumn('source_items.id', 'key_metadata.source_item_id')
					.where('source_items.project_id', project.id)
					.where('source_items.type', 'key')
					.where('source_items.lifecycle_state', 'active');
			});
	}

	private selectedTranslations(project: Project, selection: Selection, client: QueryClientContract) {
		return this.activeKeys(project, client)
			.join('translations', 'translations.source_item_id', 'key_metadata.source_item_id')
			.whereIn('key_metadata.namespace', selection.namespaces)
			.whereIn('translations.language_code', selection.languages)
			.whereIn('translations.state', selection.states);
	}

	private async *documents({
		project,
		selection,
		client,
		groups,
	}: {
		project: Project;
		selection: Selection;
		client: QueryClientContract;
		groups: DocumentIdentity[];
	}): AsyncGenerator<ExportDocument> {
		const orderedGroups = groups.toSorted(
			(a, b) => compareText(a.namespace, b.namespace) || compareText(a.languageCode, b.languageCode),
		);

		for (const { namespace, languageCode } of orderedGroups) {
			const rows: { keyName: string; text: string }[] = await this.selectedTranslations(
				project,
				{ ...selection, namespaces: [namespace], languages: [languageCode] },
				client,
			).select({ keyName: 'key_metadata.key_name', text: 'translations.text' });

			yield { namespace, languageCode, entries: rows.map(({ keyName, text }) => [keyName, text]) };
		}
	}
}
