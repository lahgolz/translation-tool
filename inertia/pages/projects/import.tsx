import { Link } from '@adonisjs/inertia/react';
import { router } from '@inertiajs/react';
import { cn } from 'cn';
import { Fragment } from 'react';

import type { Data } from '#generated/data';

import { urlFor } from '~/client';
import { ImportFilesStep } from '~/components/source-items/import-files-step';
import { ImportPreviewStep } from '~/components/source-items/import-preview-step';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from '~/components/ui/breadcrumb';
import { FieldError } from '~/components/ui/field';
import { findLanguage, formatLanguageLabel, sortProjectLanguages } from '~/lib/languages';
import { useImportSession } from '~/lib/source-items/use-import-session';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	project: Data.Projects.Project;
	breadcrumbs: { title: string; url: string; name?: string }[];
	namespaces: Data.SourceItems.ExportNamespace[];
	limits: { uploadBytes: number; files: number; entries: number; namespaceLength: number };
}>;

type Step = 'files' | 'preview';

const STEPS: { value: Step; label: string }[] = [
	{ value: 'files', label: 'Files' },
	{ value: 'preview', label: 'Preview' },
];

export default function ImportsCreate({ project, breadcrumbs, namespaces, limits }: PageProps) {
	const session = useImportSession(project.id, limits, () => {
		router.visit(urlFor('projects.translations.index', { projectId: project.id }));
	});
	const { step, draft, detected, preview, error, isProcessing } = session;

	const languageChoices = sortProjectLanguages(project.languages, project.defaultLanguage).map((code) => {
		const language = findLanguage(code);

		return { value: code, label: language ? formatLanguageLabel(language) : code };
	});
	const namespaceChoices = namespaces.flatMap((namespace) => (namespace.value ? [namespace.value] : []));

	return (
		<div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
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

			<div>
				<h1 className="font-heading text-2xl font-medium">Import translations</h1>
				<p className="text-muted-foreground text-sm">Import JSON or YAML files into {project.name}.</p>
			</div>

			<ol className="flex flex-wrap gap-2 text-sm" aria-label="Import steps">
				{STEPS.map((item, index) => (
					<li
						key={item.value}
						aria-current={item.value === step ? 'step' : undefined}
						className={cn(
							'rounded-md border px-2 py-1',
							item.value === step ? 'border-primary text-foreground font-medium' : 'text-muted-foreground',
						)}
					>
						{index + 1}. {item.label}
					</li>
				))}
			</ol>

			<output className="sr-only">{isProcessing ? 'Working...' : ''}</output>

			{error && <FieldError>{error}</FieldError>}

			{step === 'files' && (
				<ImportFilesStep
					projectId={project.id}
					files={draft.files}
					filesValid={session.filesValid}
					preview={detected}
					mode={draft.mode}
					mappings={draft.mappings}
					languageChoices={languageChoices}
					namespaces={namespaceChoices}
					limits={limits}
					processing={isProcessing}
					canPreview={session.canPreview}
					onChoose={session.chooseFiles}
					onModeChange={session.changeMode}
					onMap={session.mapFile}
					onPreview={session.refresh}
				/>
			)}

			{step === 'preview' && preview && (
				<ImportPreviewStep
					preview={preview}
					decisions={draft.decisions}
					isCurrent={session.isCurrentPreview}
					canApply={session.canApply}
					processing={isProcessing}
					onDecide={session.decide}
					onBack={session.back}
					onRefresh={session.refresh}
					onApply={session.apply}
				/>
			)}
		</div>
	);
}
