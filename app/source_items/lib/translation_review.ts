import { isReviewedTranslationState } from './types.ts';

export const REVIEW_TRANSITIONS = {
	review: {
		from: 'translated',
		to: 'reviewed',
		label: 'review',
		reason: 'Translation reviewed',
		eventType: 'translation.reviewed',
	},
	approve: {
		from: 'reviewed',
		to: 'approved',
		label: 'approve',
		reason: 'Translation approved',
		eventType: 'translation.approved',
	},
	request_changes: {
		from: 'reviewed',
		to: 'translated',
		label: 'request changes for',
		reason: 'Changes requested',
		eventType: 'translation.updated',
	},
} as const;

export type ReviewDecision = keyof typeof REVIEW_TRANSITIONS;

export function canApplyReviewDecision(translation: { text: string; state: string }, decision: ReviewDecision) {
	return Boolean(translation.text) && REVIEW_TRANSITIONS[decision].from === translation.state;
}

export function availableReviewDecisions(translation: { text: string; state: string }) {
	return (Object.keys(REVIEW_TRANSITIONS) as ReviewDecision[]).filter((decision) =>
		canApplyReviewDecision(translation, decision),
	);
}

export function sourceChangeInvalidatesTranslation(
	sourceLanguage: string,
	translation: { languageCode: string; state: string },
) {
	return translation.languageCode !== sourceLanguage && isReviewedTranslationState(translation.state);
}
