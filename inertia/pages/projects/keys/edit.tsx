import { Form } from '@adonisjs/inertia/react';
import { HeadlessModal } from 'adonis-inertia-modal/react';

import type { Data } from '#generated/data';
import type { TranslationFilters } from '#source_items/validators/translations';

import { KeyFormFields } from '~/components/source-items/key-form-fields';
import { KeyNamespace } from '~/components/source-items/key-namespace';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { closeEditorModal, EDITOR_MUTATION_OPTIONS, updateEditorWindow } from '~/lib/source-items/editor-navigation';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	filters: TranslationFilters;
	readOnly: boolean;
	canRename: boolean;
	canEditMetadata: boolean;
}>;

export default function KeysEdit({ project, keyItem, filters, readOnly, canRename, canEditMetadata }: PageProps) {
	const canSave = !readOnly && (canRename || canEditMetadata);

	return (
		<HeadlessModal>
			{() => (
				<Dialog open onOpenChange={(open) => !open && closeEditorModal(project.id, filters)}>
					<DialogContent className="sm:max-w-2xl">
						<div className="flex flex-col gap-6">
							<DialogHeader className="flex-row flex-wrap items-center gap-2">
								<DialogTitle className="wrap-anywhere">{keyItem.keyName}</DialogTitle>
								<Badge variant={keyItem.lifecycleState === 'active' ? 'default' : 'outline'}>
									{keyItem.lifecycleState}
								</Badge>

								{keyItem.namespace && (
									<div className="w-full">
										<KeyNamespace namespace={keyItem.namespace} />
									</div>
								)}
							</DialogHeader>

							{readOnly && (
								<div className="bg-muted rounded-md p-4 text-sm">
									This key is {keyItem.lifecycleState} and read-only. Restore it to make changes.
								</div>
							)}

							<Form
								key={keyItem.updatedAt}
								route="projects.keys.update"
								routeParams={{ projectId: project.id, id: keyItem.id }}
								qs={filters}
								options={EDITOR_MUTATION_OPTIONS}
								onSuccess={updateEditorWindow}
							>
								{({ errors, processing }) => (
									<>
										<KeyFormFields
											keyItem={keyItem}
											errors={errors}
											canRename={!readOnly && canRename}
											canEditMetadata={!readOnly && canEditMetadata}
										/>

										<DialogFooter className="mt-6">
											<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
												{canSave ? 'Cancel' : 'Close'}
											</DialogClose>

											{canSave && (
												<Button type="submit" disabled={processing}>
													Save changes
												</Button>
											)}
										</DialogFooter>
									</>
								)}
							</Form>
						</div>
					</DialogContent>
				</Dialog>
			)}
		</HeadlessModal>
	);
}
