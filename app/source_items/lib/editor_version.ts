import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { createHash } from 'node:crypto';

import type Translation from '../models/translation.ts';
import { sourceTextRevision } from './source_text_revision.ts';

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

	const revision = await sourceTextRevision(source, client);

	return createHash('sha256')
		.update(JSON.stringify([source.id, revision, source.text]))
		.digest('hex');
}
