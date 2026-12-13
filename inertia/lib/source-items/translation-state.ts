import type { TranslationState } from '#source_items/lib/types';

const TRANSLATION_STATE_LABELS: Record<TranslationState, string> = {
	untranslated: 'Untranslated',
	translated: 'Translated',
	reviewed: 'Reviewed',
	approved: 'Approved',
	outdated: 'Outdated',
};

const TRANSLATION_STATE_COLORS: Record<TranslationState, string> = {
	untranslated: 'bg-gray-300',
	translated: 'bg-yellow-300',
	reviewed: 'bg-blue-400',
	approved: 'bg-green-500',
	outdated: 'bg-red-400',
};

export function translationStateLabel(state: string) {
	return Object.hasOwn(TRANSLATION_STATE_LABELS, state) ? TRANSLATION_STATE_LABELS[state as TranslationState] : state;
}

export function translationStateIndicatorColorClass(state: string) {
	return Object.hasOwn(TRANSLATION_STATE_COLORS, state)
		? TRANSLATION_STATE_COLORS[state as TranslationState]
		: 'bg-gray-300';
}
