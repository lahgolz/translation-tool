import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { createHash } from 'node:crypto';

import type Translation from '../models/translation.ts';
import TranslationVersion from '../models/translation_version.ts';

export type EditorVersion = {
	expectedDefaultLanguage: string;
	expectedValue: string;
	expectedSource: string;
};

export function editorValueVersion(translation: Translation | undefined) {
	return translation ? `${translation.id}:${translation.versionNumber}` : 'missing';
}

export async function editorSourceVersion(source: Translation | undefined, client?: QueryClientContract) {
	if (!source) {
		return 'missing';
	}

	const latestEdit = await TranslationVersion.query({ client })
		.select('versionNumber')
		.where('translationId', source.id)
		.where('versionNumber', '<=', source.versionNumber)
		.where((query) => query.whereNull('textBefore').orWhereColumn('textBefore', '<>', 'text_after'))
		.orderBy('versionNumber', 'desc')
		.first();

	return createHash('sha256')
		.update(JSON.stringify([source.id, latestEdit?.versionNumber ?? 0, source.text]))
		.digest('hex');
}
