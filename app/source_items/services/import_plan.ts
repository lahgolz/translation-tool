import { keyIdentity } from '../lib/key_identity.ts';
import { sourceChangeInvalidatesTranslation } from '../lib/translation_review.ts';
import {
	type ImportCounts,
	type ImportDecision,
	type ImportMode,
	type ImportPreviewRow,
	isReviewedTranslationState,
} from '../lib/types.ts';
import { compareText } from '../lib/utils.ts';
import type SourceItem from '../models/source_item.ts';
import type Translation from '../models/translation.ts';
import type { ImportFileError, ParsedImportFile } from './import_parser.ts';

export interface ExistingImportKey {
	sourceItem: Pick<SourceItem, 'id' | 'lifecycleState'>;
	translations: Map<string, Pick<Translation, 'id' | 'languageCode' | 'state' | 'text' | 'versionNumber'>>;
}

export interface MappedImportFile {
	file: ParsedImportFile;
	language: string;
	namespace: string;
}

interface RowContext {
	defaultLanguage: string;
	mode: ImportMode;
	decisions: Map<string, ImportDecision>;
	errors: ImportFileError[];
}

export function importEntryId(namespace: string, keyName: string, language: string) {
	return JSON.stringify([namespace, keyName, language]);
}

function resolveDecision(
	row: ImportPreviewRow,
	conflict: NonNullable<ImportPreviewRow['conflict']>,
	context: RowContext,
) {
	row.conflict = conflict;
	row.decision = context.decisions.get(row.id) ?? null;
	const outcomes = { overwrite: 'update', skip: 'skip' } as const;
	row.outcome = row.decision ? outcomes[row.decision] : 'conflict';
}

function classifyInactive({
	row,
	state,
	context,
	file,
}: {
	row: ImportPreviewRow;
	state: string;
	context: RowContext;
	file: string;
}) {
	row.reason = `Key is ${state}`;

	resolveDecision(row, 'inactive', context);

	if (row.decision !== 'overwrite') {
		return;
	}

	row.decision = null;
	row.outcome = 'conflict';

	context.errors.push({
		file,
		message: `"${row.keyName}" is ${state} and can't be overwritten. Skip it, or restore the key and refresh the preview.`,
	});
}

function classify({
	row,
	key,
	context,
	file,
}: {
	row: ImportPreviewRow;
	key: ExistingImportKey | undefined;
	context: RowContext;
	file: string;
}) {
	const translation = key?.translations.get(row.language);

	if (!key) {
		if (context.mode === 'update_existing') {
			row.outcome = 'skip';
			row.reason = 'Key does not exist';
		}
	} else if (context.mode === 'create_only') {
		row.outcome = 'skip';
		row.reason = 'Key already exists';
	} else if (key.sourceItem.lifecycleState !== 'active') {
		classifyInactive({ row, state: key.sourceItem.lifecycleState, context, file });
	} else if (translation?.text === row.after) {
		row.outcome = 'unchanged';
	} else if (translation) {
		row.outcome = 'update';

		if (row.isSource || isReviewedTranslationState(translation.state)) {
			resolveDecision(row, row.isSource ? 'source_changed' : 'reviewed_changed', context);
		}
	}

	if (key && row.isSource && row.conflict !== 'inactive' && row.outcome !== 'unchanged' && row.outcome !== 'skip') {
		row.invalidates = key.translations
			.values()
			.filter((item) => sourceChangeInvalidatesTranslation(context.defaultLanguage, item))
			.map((item) => ({ language: item.languageCode, state: item.state }))
			.toArray()
			.toSorted((a, b) => compareText(a.language, b.language));
	}
}

function buildRows(mapped: MappedImportFile[], existing: Map<string, ExistingImportKey>, context: RowContext) {
	const rows: ImportPreviewRow[] = [];

	for (const { file, language, namespace } of mapped) {
		for (const [keyName, text] of file.entries) {
			const key = existing.get(keyIdentity(namespace, keyName));
			const translation = key?.translations.get(language);
			const row: ImportPreviewRow = {
				id: importEntryId(namespace, keyName, language),
				file: file.path,
				namespace,
				keyName,
				language,
				isSource: language === context.defaultLanguage,
				newKey: !key,
				outcome: 'create',
				conflict: null,
				decision: null,
				before: translation?.text ?? null,
				after: text,
				stateBefore: translation?.state ?? null,
				reason: null,
				invalidates: [],
			};

			classify({ row, key, context, file: file.path });

			rows.push(row);
		}
	}

	return rows;
}

function countRows(rows: ImportPreviewRow[], keysCreated: number): ImportCounts {
	const count = (outcome: ImportPreviewRow['outcome']) => rows.filter((row) => row.outcome === outcome).length;

	return {
		keysCreated,
		valuesCreated: count('create'),
		valuesUpdated: count('update'),
		unchanged: count('unchanged'),
		skipped: count('skip'),
		conflicts: count('conflict'),
		invalidations: rows
			.filter((row) => row.outcome === 'create' || row.outcome === 'update')
			.reduce((total, row) => total + row.invalidates.length, 0),
	};
}

function invalidationWarnings(rows: ImportPreviewRow[], targetStates: Map<string, 'translated' | 'untranslated'>) {
	const warnings = [];

	for (const row of rows) {
		const { invalidates } = row;

		if (invalidates.length === 0) {
			continue;
		}

		for (const invalidation of invalidates) {
			const after = targetStates.get(importEntryId(row.namespace, row.keyName, invalidation.language));

			if (after && row.outcome !== 'conflict') {
				invalidation.finalState = after;
			}
		}

		warnings.push(
			`Overwriting the source of "${row.keyName}" marks ${invalidates.length} reviewed or approved translation${invalidates.length === 1 ? '' : 's'} as outdated.`,
		);
	}

	return warnings;
}

export function planImport(mapped: MappedImportFile[], existing: Map<string, ExistingImportKey>, context: RowContext) {
	const rows = buildRows(mapped, existing, context);
	const newKeys = new Map<string, { keyName: string; namespace: string; sourceText: string }>();
	const sourceChanges: { sourceItemId: number; text: string; minorChange: false }[] = [];
	const targets: { key: string; sourceItemId?: number; languageCode: string; text: string }[] = [];
	const targetStates = new Map<string, 'translated' | 'untranslated'>();

	for (const row of rows) {
		if (row.outcome !== 'create' && row.outcome !== 'update') {
			continue;
		}

		const key = keyIdentity(row.namespace, row.keyName);
		const current = existing.get(key);

		if (!current) {
			newKeys.set(key, {
				keyName: row.keyName,
				namespace: row.namespace,
				sourceText: row.isSource ? row.after : (newKeys.get(key)?.sourceText ?? ''),
			});
		}

		if (!row.isSource) {
			targets.push({ key, sourceItemId: current?.sourceItem.id, languageCode: row.language, text: row.after });
			targetStates.set(row.id, row.after.length > 0 ? 'translated' : 'untranslated');
		} else if (current) {
			sourceChanges.push({ sourceItemId: current.sourceItem.id, text: row.after, minorChange: false });
		}
	}

	const warnings = invalidationWarnings(rows, targetStates);

	return { rows, counts: countRows(rows, newKeys.size), warnings, newKeys, sourceChanges, targets };
}
