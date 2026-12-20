export type SourceItemType = 'key' | 'draft' | 'request';

export type SourceItemLifecycleState =
	| 'draft'
	| 'ready_for_key'
	| 'active'
	| 'deprecated'
	| 'archived'
	| 'trashed'
	| 'deleted';

export const TRANSLATION_STATES = ['untranslated', 'translated', 'reviewed', 'approved', 'outdated'] as const;

export type TranslationState = (typeof TRANSLATION_STATES)[number];

export type ChangeSource =
	| 'manual_edit'
	| 'import'
	| 'restore'
	| 'review'
	| 'source_change'
	| 'change_request'
	| 'translation_memory'
	| 'bulk_operation'
	| 'api'
	| 'system';

export const REVIEWED_TRANSLATION_STATES = ['reviewed', 'approved'] as const satisfies readonly TranslationState[];

export function isReviewedTranslationState(state: string) {
	return REVIEWED_TRANSLATION_STATES.some((reviewed) => reviewed === state);
}

export interface ImportAttribution {
	importEventId?: number | null;
}

export type ImportMode = 'create_only' | 'update_existing' | 'upsert';

export type ImportDecision = 'skip' | 'overwrite';

export type ImportOutcome = 'create' | 'update' | 'unchanged' | 'skip' | 'conflict';

export type ImportConflict = 'source_changed' | 'reviewed_changed' | 'inactive';

export interface ImportPreviewFile {
	path: string;
	format: 'json' | 'yaml';
	structure: 'flat' | 'nested';
	entries: number;
	detectedLanguage: string;
	detectedNamespace: string | null;
	language: string | null;
	namespace: string;
}

export interface ImportPreviewRow {
	id: string;
	file: string;
	namespace: string;
	keyName: string;
	language: string;
	isSource: boolean;
	newKey: boolean;
	outcome: ImportOutcome;
	conflict: ImportConflict | null;
	decision: ImportDecision | null;
	before: string | null;
	after: string;
	stateBefore: string | null;
	reason: string | null;
	invalidates: { language: string; state: string; finalState?: 'translated' | 'untranslated' }[];
}

export interface ImportCounts {
	keysCreated: number;
	valuesCreated: number;
	valuesUpdated: number;
	unchanged: number;
	skipped: number;
	conflicts: number;
	invalidations: number;
}

export interface ImportPreview {
	mode: ImportMode;
	files: ImportPreviewFile[];
	rows: ImportPreviewRow[];
	errors: { file: string | null; message: string }[];
	warnings: string[];
	counts: ImportCounts;
	token: string | null;
	reviewToken: string | null;
	decisionsReset: boolean;
}

export interface ImportSummary {
	importEventId: number;
	counts: ImportCounts;
}
