import { Form, Link } from '@adonisjs/inertia/react';
import { Fragment } from 'react';

import type { Data } from '#generated/data';

import { KeyFormFields } from '~/components/key-form-fields';
import { KeyLifecycleActions } from '~/components/key-lifecycle-actions';
import { Badge } from '~/components/ui/badge';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from '~/components/ui/breadcrumb';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	keyItem: Data.SourceItems.Key;
	readOnly: boolean;
	breadcrumbs: { title: string; url: string; name?: string }[];
	canRename: boolean;
	canEditMetadata: boolean;
	canArchive: boolean;
	canTrash: boolean;
	canRestore: boolean;
}>;

export default function KeysShow({
	project,
	keyItem,
	readOnly,
	breadcrumbs,
	canRename,
	canEditMetadata,
	canArchive,
	canTrash,
	canRestore,
}: PageProps) {
	const canSave = !readOnly && (canRename || canEditMetadata);

	return (
		<div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
			<Breadcrumb>
				<BreadcrumbList>
					{breadcrumbs.map((crumb, index) => (
						<Fragment key={crumb.url}>
							<BreadcrumbItem>
								{index === breadcrumbs.length - 1 ? (
									<BreadcrumbPage>{crumb.title}</BreadcrumbPage>
								) : (
									<BreadcrumbLink render={<Link href={crumb.url} />}>{crumb.title}</BreadcrumbLink>
								)}
							</BreadcrumbItem>
							{index < breadcrumbs.length - 1 && <BreadcrumbSeparator />}
						</Fragment>
					))}
				</BreadcrumbList>
			</Breadcrumb>

			<div className="flex items-center justify-between">
				<div>
					<div className="flex items-center gap-2">
						<h1 className="font-heading text-2xl font-medium">{keyItem.keyName}</h1>
						<Badge variant={keyItem.lifecycleState === 'active' ? 'default' : 'outline'}>
							{keyItem.lifecycleState}
						</Badge>
					</div>
					{keyItem.namespace && <p className="text-muted-foreground text-sm">{keyItem.namespace}</p>}
				</div>

				<KeyLifecycleActions
					project={project}
					keyItem={keyItem}
					canArchive={canArchive}
					canTrash={canTrash}
					canRestore={canRestore}
				/>
			</div>

			{readOnly && (
				<div className="bg-muted rounded-md p-4 text-sm">
					This key is {keyItem.lifecycleState} and read-only. Restore it to make changes.
				</div>
			)}

			<Form key={keyItem.updatedAt} route="projects.keys.update" routeParams={{ slug: project.slug, id: keyItem.id }}>
				{({ errors, processing }) => (
					<KeyFormFields
						keyItem={keyItem}
						errors={errors}
						processing={processing}
						readOnly={readOnly}
						canRename={canRename}
						canEditMetadata={canEditMetadata}
						canSave={canSave}
					/>
				)}
			</Form>
		</div>
	);
}
