const TRANSLATION_STATE_LABELS: Record<string, string> = {
	untranslated: 'Untranslated',
	translated: 'Translated',
	reviewed: 'Reviewed',
	approved: 'Approved',
	outdated: 'Outdated',
};

const TRANSLATION_STATE_COLORS: Record<string, string> = {
	untranslated: 'bg-gray-300',
	translated: 'bg-yellow-300',
	reviewed: 'bg-blue-400',
	approved: 'bg-green-500',
	outdated: 'bg-red-400',
};

export function translationStateLabel(state: string) {
	return TRANSLATION_STATE_LABELS[state] ?? state;
}

export function translationStateIndicatorColorClass(state: string) {
	return TRANSLATION_STATE_COLORS[state] ?? 'bg-gray-300';
}
