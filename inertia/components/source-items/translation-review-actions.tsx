import { Form } from '@adonisjs/inertia/react';
import type { Page } from '@inertiajs/core';

import type { EditorVersion } from '#source_items/lib/editor_version';
import type { ReviewDecision } from '#source_items/lib/translation_review';
import type { TranslationFilters } from '#source_items/validators/translations';

import { EditorVersionFields } from '~/components/source-items/editor-version-fields';
import { Button } from '~/components/ui/button';
import { EDITOR_MUTATION_OPTIONS } from '~/lib/source-items/editor-navigation';

const ACTIONS = {
	review: { route: 'projects.keys.translations.review', label: 'Mark as reviewed', variant: 'secondary' },
	approve: { route: 'projects.keys.translations.approve', label: 'Approve', variant: 'default' },
	request_changes: { route: 'projects.keys.translations.requestChanges', label: 'Request changes', variant: 'outline' },
} as const;

export function TranslationReviewActions({
	routeParams,
	version,
	filters,
	decisions,
	disabled,
	onStart,
	onFinish,
	onSuccess,
}: {
	routeParams: { projectId: number; id: number; language: string };
	version: EditorVersion;
	filters: TranslationFilters;
	decisions: ReviewDecision[];
	disabled: boolean;
	onStart: () => void;
	onFinish: () => void;
	onSuccess: (page: Page) => void;
}) {
	return (
		<div className="flex flex-wrap justify-end gap-2 border-t pt-4">
			{decisions.map((decision) => {
				const { route, label, variant } = ACTIONS[decision];

				return (
					<Form
						key={decision}
						route={route}
						routeParams={routeParams}
						qs={filters}
						options={EDITOR_MUTATION_OPTIONS}
						onStart={onStart}
						onFinish={onFinish}
						onSuccess={onSuccess}
					>
						<EditorVersionFields version={version} />

						<Button type="submit" variant={variant} disabled={disabled}>
							{label}
						</Button>
					</Form>
				);
			})}
		</div>
	);
}
