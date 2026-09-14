import { Form } from '@adonisjs/inertia/react';
import { Modal } from 'adonis-inertia-modal/react';
import { XIcon } from 'lucide-react';

import type { Data } from '#generated/data';

import { KeyFormFields } from '~/components/key-form-fields';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	readOnly: boolean;
	canRename: boolean;
	canEditMetadata: boolean;
}>;

export default function KeysEdit({ project, keyItem, readOnly, canRename, canEditMetadata }: PageProps) {
	const canSave = !readOnly && (canRename || canEditMetadata);

	return (
		<Modal closeButton={false}>
			{({ close }) => (
				<div className="flex flex-col gap-6">
					<div className="flex items-center gap-2">
						<h2 className="font-heading leading-none font-medium">{keyItem.keyName}</h2>
						<Badge variant={keyItem.lifecycleState === 'active' ? 'default' : 'outline'}>
							{keyItem.lifecycleState}
						</Badge>
					</div>

					{readOnly && (
						<div className="bg-muted rounded-md p-4 text-sm">
							This key is {keyItem.lifecycleState} and read-only. Restore it to make changes.
						</div>
					)}

					<Form
						key={keyItem.updatedAt}
						route="projects.keys.update"
						routeParams={{ slug: project.slug, id: keyItem.id }}
					>
						{({ errors, processing }) => (
							<KeyFormFields
								keyItem={keyItem}
								errors={errors}
								processing={processing}
								readOnly={readOnly}
								canRename={canRename}
								canEditMetadata={canEditMetadata}
								canSave={canSave}
								showSourceText={false}
							/>
						)}
					</Form>

					<Button type="button" variant="ghost" size="icon-sm" className="absolute top-4 right-4" onClick={close}>
						<XIcon />
						<span className="sr-only">Close</span>
					</Button>
				</div>
			)}
		</Modal>
	);
}
