import { Link } from '@adonisjs/inertia/react';
import { router } from '@inertiajs/react';
import { cn } from 'cn';
import { Fragment, useState } from 'react';

import type { Data } from '#generated/data';
import type { ImportDecision, ImportMode, ImportPreview } from '#source_items/types';

import { urlFor } from '~/client';
import { ImportFilesStep, type ImportMapping } from '~/components/source-items/import-files-step';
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
import {
	applyImport,
	type ImportResponse,
	type ImportSettings,
	previewImport,
} from '~/lib/source-items/import-request';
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
	const [step, setStep] = useState<Step>('files');
	const [files, setFiles] = useState<File[]>([]);
	const [filesValid, setFilesValid] = useState(false);
	const [mode, setMode] = useState<ImportMode>('upsert');
	const [mappings, setMappings] = useState<Partial<Record<string, ImportMapping>>>({});
	const [decisions, setDecisions] = useState<Partial<Record<string, ImportDecision>>>({});
	const [preview, setPreview] = useState<ImportPreview | null>(null);
	const [processing, setProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const languageChoices = sortProjectLanguages(project.languages, project.defaultLanguage).map((code) => {
		const language = findLanguage(code);

		return { value: code, label: language ? formatLanguageLabel(language) : code };
	});
	const namespaceChoices = namespaces.flatMap((namespace) => (namespace.value ? [namespace.value] : []));

	const settings = (): ImportSettings => ({
		mode,
		mappings: preview?.files.map((file) => ({
			file: file.path,
			language: mappings[file.path]?.language ?? null,
			namespace: mappings[file.path]?.namespace ?? '',
		})),
		decisions: Object.entries(decisions).flatMap(([entry, decision]) => (decision ? { entry, decision } : [])),
	});

	const reset = (chosen: File[]) => {
		setFiles(chosen);
		setFilesValid(false);
		setPreview(null);
		setMappings({});
		setDecisions({});
		setError(null);
	};

	const run = async (request: () => Promise<ImportResponse>, onResult: (result: ImportResponse) => void) => {
		setProcessing(true);
		setError(null);

		try {
			const result = await request();

			if (result.kind === 'error') {
				setError(result.message);
			} else {
				onResult(result);
			}
		} catch {
			setError('Could not reach the server. Check your connection and try again.');
		}

		setProcessing(false);
	};

	const chooseFiles = async (chosen: File[]) => {
		reset(chosen);

		if (chosen.length === 0) {
			return;
		}

		await run(
			async () => previewImport(project.slug, chosen, { mode }),
			(result) => {
				if (result.kind !== 'preview') {
					return;
				}

				setPreview(result.preview);
				setFilesValid(result.preview.errors.length === 0);

				if (result.preview.errors.length === 0) {
					setMappings(
						Object.fromEntries(
							result.preview.files.map((file) => [file.path, { language: file.language, namespace: file.namespace }]),
						),
					);
				}
			},
		);
	};

	const refresh = async () => {
		const current = settings();

		await run(
			async () => previewImport(project.slug, files, current),
			(result) => {
				if (result.kind !== 'preview') {
					return;
				}

				setPreview(result.preview);
				setStep('preview');
			},
		);
	};

	const apply = async () => {
		await run(
			async () => applyImport(project.slug, files, settings(), preview?.token ?? ''),
			(result) => {
				if (result.kind === 'applied') {
					router.visit(urlFor('projects.translations.index', { slug: project.slug }));
				} else if (result.kind === 'stale') {
					setPreview(result.preview);
					setError(result.message);
				}
			},
		);
	};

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

			<output className="sr-only">{processing ? 'Working...' : ''}</output>

			{error && <FieldError>{error}</FieldError>}

			{step === 'files' && (
				<ImportFilesStep
					projectSlug={project.slug}
					files={files}
					filesValid={filesValid}
					preview={preview}
					mode={mode}
					mappings={mappings}
					languageChoices={languageChoices}
					namespaces={namespaceChoices}
					limits={limits}
					processing={processing}
					onChoose={chooseFiles}
					onModeChange={setMode}
					onMap={(path, mapping) => setMappings((current) => ({ ...current, [path]: mapping }))}
					onPreview={refresh}
				/>
			)}

			{step === 'preview' && preview && (
				<ImportPreviewStep
					preview={preview}
					decisions={decisions}
					processing={processing}
					onDecide={(entry, decision) => setDecisions((current) => ({ ...current, [entry]: decision }))}
					onBack={() => setStep('files')}
					onRefresh={refresh}
					onApply={apply}
				/>
			)}
		</div>
	);
}
