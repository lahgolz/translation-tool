import { Form } from '@adonisjs/inertia/react';

import type { Data } from '#generated/data';
import type { ReviewDecision } from '#source_items/translation_review';
import type { TranslationFilters } from '#source_items/validators/translations';

import { Button } from '~/components/ui/button';

type TranslationReviewActionsProps = {
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	languageCode: string;
	filters: TranslationFilters;
	decisions: ReviewDecision[];
	onSuccess: () => void;
};

export function TranslationReviewActions({
	project,
	keyItem,
	languageCode,
	filters,
	decisions,
	onSuccess,
}: TranslationReviewActionsProps) {
	return (
		<div className="flex flex-wrap justify-end gap-2 border-t pt-4">
			{decisions.includes('review') && (
				<Form
					route="projects.keys.translations.review"
					routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
					qs={filters}
					onSuccess={onSuccess}
				>
					{({ processing }: { processing: boolean }) => (
						<Button type="submit" variant="secondary" disabled={processing}>
							Mark as reviewed
						</Button>
					)}
				</Form>
			)}

			{decisions.includes('approve') && (
				<Form
					route="projects.keys.translations.approve"
					routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
					qs={filters}
					onSuccess={onSuccess}
				>
					{({ processing }: { processing: boolean }) => (
						<Button type="submit" disabled={processing}>
							Approve
						</Button>
					)}
				</Form>
			)}

			{decisions.includes('request_changes') && (
				<Form
					route="projects.keys.translations.requestChanges"
					routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
					qs={filters}
					onSuccess={onSuccess}
				>
					{({ processing }: { processing: boolean }) => (
						<Button type="submit" variant="outline" disabled={processing}>
							Request changes
						</Button>
					)}
				</Form>
			)}
		</div>
	);
}
