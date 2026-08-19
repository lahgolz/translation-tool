export type SourceItemType = 'key' | 'draft' | 'request';

export type SourceItemLifecycleState =
	| 'draft'
	| 'ready_for_key'
	| 'active'
	| 'deprecated'
	| 'archived'
	| 'trashed'
	| 'deleted';

export type TranslationState = 'untranslated' | 'translated' | 'reviewed' | 'approved' | 'outdated';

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

export const REVIEWED_TRANSLATION_STATES: TranslationState[] = ['reviewed', 'approved'];
