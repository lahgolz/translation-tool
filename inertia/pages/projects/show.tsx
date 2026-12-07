import { Link } from '@adonisjs/inertia/react';
import { ModalLink } from 'adonis-inertia-modal/react';
import { SettingsIcon } from 'lucide-react';
import { Fragment } from 'react';

import type { Data } from '#generated/data';

import { urlFor } from '~/client';
import { LanguageCard } from '~/components/projects/language-card';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from '~/components/ui/breadcrumb';
import { Button, buttonVariants } from '~/components/ui/button';
import { findLanguage, formatLanguageLabel, sortProjectLanguages } from '~/lib/languages';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	breadcrumbs: { title: string; url: string; name?: string }[];
	canManageProject: boolean;
	canExport: boolean;
	canImport: boolean;
}>;

export default function ProjectsShow({ project, breadcrumbs, canManageProject, canExport, canImport }: PageProps) {
	return (
		<div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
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
				<div className="flex items-center gap-3">
					{project.pictureUrl ? (
						<img src={project.pictureUrl} alt="" data-slot="project-picture" className="size-10 rounded object-cover" />
					) : (
						<div className="bg-muted size-10 rounded" />
					)}

					<div>
						<h1 className="font-heading text-2xl font-medium">{project.name}</h1>
						<p className="text-muted-foreground text-sm">{project.slug}</p>
					</div>
				</div>

				<div className="flex gap-2">
					{canImport && (
						<Link
							route="projects.import.create"
							routeParams={{ slug: project.slug }}
							className={buttonVariants({ variant: 'outline' })}
						>
							Import
						</Link>
					)}

					{canExport && (
						<ModalLink href={urlFor('projects.export.create', { slug: project.slug })} as={Button} variant="outline">
							Export
						</ModalLink>
					)}

					{canManageProject && (
						<Link
							route="projects.settings"
							routeParams={{ slug: project.slug }}
							className={buttonVariants({ variant: 'outline' })}
						>
							<SettingsIcon data-icon="inline-start" />
							Settings
						</Link>
					)}
				</div>
			</div>

			<div className="flex flex-col gap-3">
				{sortProjectLanguages(project.languages, project.defaultLanguage).map((code) => {
					const language = findLanguage(code);

					return (
						<div key={code} className="relative">
							<div className="absolute inset-0 [&>a]:block [&>a]:size-full">
								<Link
									href={urlFor('projects.translations.index', { slug: project.slug }, { qs: { languages: code } })}
									aria-label={language ? formatLanguageLabel(language) : code}
								/>
							</div>
							<LanguageCard code={code} />
						</div>
					);
				})}
			</div>
		</div>
	);
}
