import { Form } from '@adonisjs/inertia/react';

import type { Data } from '#generated/data';

import { Button } from '~/components/ui/button';

type TranslationReviewActionsProps = {
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	languageCode: string;
	languages?: string;
	translationState: string;
	canReview: boolean;
	canApprove: boolean;
	onSuccess: () => void;
};

export function TranslationReviewActions({
	project,
	keyItem,
	languageCode,
	languages,
	translationState,
	canReview,
	canApprove,
	onSuccess,
}: TranslationReviewActionsProps) {
	const canTakeAction =
		(translationState === 'translated' && canReview) || (translationState === 'reviewed' && (canReview || canApprove));

	if (!canTakeAction) {
		return null;
	}

	return (
		<div className="flex flex-wrap justify-end gap-2 border-t pt-4">
			{translationState === 'translated' && (
				<Form
					route="projects.keys.translations.review"
					routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
					qs={languages ? { languages } : undefined}
					onSuccess={onSuccess}
				>
					{({ processing }: { processing: boolean }) => (
						<Button type="submit" variant="secondary" disabled={processing}>
							Mark as reviewed
						</Button>
					)}
				</Form>
			)}

			{translationState === 'reviewed' && canApprove && (
				<Form
					route="projects.keys.translations.approve"
					routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
					qs={languages ? { languages } : undefined}
					onSuccess={onSuccess}
				>
					{({ processing }: { processing: boolean }) => (
						<Button type="submit" disabled={processing}>
							Approve translation
						</Button>
					)}
				</Form>
			)}

			{translationState === 'reviewed' && canReview && (
				<Form
					route="projects.keys.translations.requestChanges"
					routeParams={{ slug: project.slug, id: keyItem.id, language: languageCode }}
					qs={languages ? { languages } : undefined}
					onSuccess={onSuccess}
				>
					{({ processing }: { processing: boolean }) => (
						<Button type="submit" variant="outline" disabled={processing}>
							Send back for changes
						</Button>
					)}
				</Form>
			)}
		</div>
	);
}
