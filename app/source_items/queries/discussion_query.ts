import db from '@adonisjs/lucid/services/db';

export async function openThreadCounts(itemIds: number[]) {
	const counts = new Map<number, Map<string | null, number>>();

	if (itemIds.length === 0) {
		return counts;
	}

	const rows = await db
		.from('discussion_threads')
		.whereIn('source_item_id', itemIds)
		.where('status', 'open')
		.select('source_item_id', 'language_code')
		.count('* as total')
		.groupBy('source_item_id', 'language_code');

	for (const { source_item_id, language_code, total } of rows) {
		const scopes = counts.get(source_item_id) ?? new Map<string | null, number>();

		scopes.set(language_code, Number(total));
		counts.set(source_item_id, scopes);
	}

	return counts;
}
