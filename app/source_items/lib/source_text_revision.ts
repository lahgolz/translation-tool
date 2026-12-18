import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import type Translation from '../models/translation.ts';
import TranslationVersion from '../models/translation_version.ts';

function textChanges(client?: QueryClientContract) {
	return TranslationVersion.query({ client }).where((query) =>
		query.whereNull('textBefore').orWhereColumn('textBefore', '<>', 'text_after'),
	);
}

export async function sourceTextRevision(source: Translation | undefined, client?: QueryClientContract) {
	if (!source) {
		return 0;
	}

	const latest = await textChanges(client)
		.select('versionNumber')
		.where('translationId', source.id)
		.where('versionNumber', '<=', source.versionNumber)
		.orderBy('versionNumber', 'desc')
		.first();

	return latest?.versionNumber ?? 1;
}

export async function sourceTextRevisions(sources: Translation[], client: QueryClientContract) {
	if (sources.length === 0) {
		return new Map<number, number>();
	}

	const revisions = await textChanges(client)
		.whereIn(
			'translationId',
			sources.map(({ id }) => id),
		)
		.select('translationId')
		.groupBy('translationId')
		.max('version_number as revision');

	return new Map(revisions.map((row) => [row.translationId, Number(row.$extras.revision)]));
}
