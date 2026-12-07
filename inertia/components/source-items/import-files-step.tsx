import { Link } from '@adonisjs/inertia/react';
import { cn } from 'cn';
import { useState } from 'react';

import type { ImportMode, ImportPreview } from '#source_items/types';

import { ImportNamespaceCombobox } from '~/components/source-items/import-namespace-combobox';
import { ImportStepHeading } from '~/components/source-items/import-step-heading';
import { Button, buttonVariants } from '~/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';

const BYTES_PER_KIB = 1024;
const BYTES_PER_MIB = BYTES_PER_KIB * BYTES_PER_KIB;

export type ImportMapping = { language: string | null; namespace: string };

const MODES: { value: ImportMode; label: string; description: string }[] = [
	{ value: 'upsert', label: 'Create and update', description: 'Create missing keys and update existing ones.' },
	{ value: 'create_only', label: 'Create only', description: 'Only create missing keys. Existing keys are skipped.' },
	{
		value: 'update_existing',
		label: 'Update existing',
		description: 'Only update existing keys. Missing keys are skipped.',
	},
];

type Props = {
	projectSlug: string;
	files: File[];
	filesValid: boolean;
	preview: ImportPreview | null;
	mode: ImportMode;
	mappings: Partial<Record<string, ImportMapping>>;
	languageChoices: { value: string; label: string }[];
	namespaces: string[];
	limits: { uploadBytes: number; files: number; entries: number; namespaceLength: number };
	processing: boolean;
	onChoose: (files: File[]) => void;
	onModeChange: (mode: ImportMode) => void;
	onMap: (path: string, mapping: ImportMapping) => void;
	onPreview: () => void;
};

function formatBytes(bytes: number) {
	return bytes >= BYTES_PER_MIB
		? `${(bytes / BYTES_PER_MIB).toFixed(1)} MB`
		: `${Math.max(1, Math.round(bytes / BYTES_PER_KIB))} KB`;
}

export function ImportFilesStep({
	projectSlug,
	files,
	filesValid,
	preview,
	mode,
	mappings,
	languageChoices,
	namespaces,
	limits,
	processing,
	onChoose,
	onModeChange,
	onMap,
	onPreview,
}: Props) {
	const [dragging, setDragging] = useState(false);

	const batchNamespacesFor = (path: string) => [
		...new Set(
			Object.entries(mappings).flatMap(([other, mapping]) =>
				other !== path && mapping?.namespace.trim() ? [mapping.namespace.trim()] : [],
			),
		),
	];

	const errors = preview?.errors ?? [];
	const unattached = errors.filter((item) => files.every((file) => file.name !== item.file));
	const mappable = preview !== null && filesValid;
	const processingLabel = preview ? 'Previewing...' : 'Reading files...';

	return (
		<section className="flex flex-col gap-4" aria-labelledby="import-step-heading">
			<ImportStepHeading>Upload files</ImportStepHeading>

			<Field data-invalid={errors.length > 0 ? true : undefined}>
				<FieldLabel htmlFor="import-files">Files</FieldLabel>

				<div
					onDragOver={(event) => {
						event.preventDefault();
						setDragging(true);
					}}
					onDragLeave={() => setDragging(false)}
					onDrop={(event) => {
						event.preventDefault();
						setDragging(false);

						if (!processing) {
							onChoose([...event.dataTransfer.files]);
						}
					}}
					className={cn(
						'flex flex-col gap-2 rounded-md border border-dashed p-4',
						dragging && 'border-primary bg-muted/50',
					)}
				>
					<Input
						id="import-files"
						type="file"
						multiple
						accept=".json,.yaml,.yml,.zip"
						disabled={processing}
						aria-describedby="import-files-description"
						onChange={(event) => onChoose([...(event.target.files ?? [])])}
					/>

					<FieldDescription id="import-files-description">
						Drop files here or choose them. JSON, YAML, or one ZIP from Export. Up to {formatBytes(limits.uploadBytes)},{' '}
						{limits.files} files, and {limits.entries.toLocaleString()} entries.
					</FieldDescription>
				</div>
			</Field>

			{files.length > 0 && (
				<ul className="flex flex-col gap-2" aria-label="Selected files">
					{files.map((file) => (
						<li key={file.name} className="flex flex-col gap-1 rounded-md border p-2 text-sm">
							<div className="flex items-center justify-between gap-2">
								<span className="font-medium break-all">{file.name}</span>

								<div className="flex shrink-0 items-center gap-2">
									<span className="text-muted-foreground">{formatBytes(file.size)}</span>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={processing}
										aria-label={`Remove ${file.name}`}
										onClick={() => onChoose(files.filter((item) => item !== file))}
									>
										Remove
									</Button>
								</div>
							</div>

							{errors
								.filter((item) => item.file === file.name)
								.map((item) => (
									<FieldError key={item.message}>{item.message}</FieldError>
								))}
						</li>
					))}
				</ul>
			)}

			{unattached.map((item) => (
				<FieldError key={`${item.file}:${item.message}`}>
					{item.file ? `${item.file}: ${item.message}` : item.message}
				</FieldError>
			))}

			{mappable && (
				<>
					<p className="text-muted-foreground text-sm">
						Check the language and namespace for each file. Keys are matched by namespace and key name.
					</p>

					<Field className="max-w-sm">
						<FieldLabel htmlFor="import-mode">Import mode</FieldLabel>

						<Select value={mode} onValueChange={(value) => value && onModeChange(value)} items={MODES}>
							<SelectTrigger id="import-mode" className="w-full" disabled={processing}>
								<SelectValue />
							</SelectTrigger>

							<SelectContent>
								<SelectGroup>
									{MODES.map((choice) => (
										<SelectItem key={choice.value} value={choice.value}>
											{choice.label}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>

						<FieldDescription>{MODES.find((choice) => choice.value === mode)?.description}</FieldDescription>
					</Field>

					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>File</TableHead>
								<TableHead>Language</TableHead>
								<TableHead>Namespace</TableHead>
							</TableRow>
						</TableHeader>

						<TableBody>
							{preview.files.map((file) => {
								const mapping = mappings[file.path] ?? { language: null, namespace: '' };

								return (
									<TableRow key={file.path}>
										<TableCell className="align-top whitespace-normal">
											<span className="font-medium break-all">{file.path}</span>
											<span className="text-muted-foreground block text-xs">
												{file.entries} {file.entries === 1 ? 'entry' : 'entries'}
											</span>
										</TableCell>

										<TableCell className="align-top">
											<Select
												value={mapping.language}
												onValueChange={(value) => onMap(file.path, { ...mapping, language: value })}
												items={languageChoices}
											>
												<SelectTrigger aria-label={`Language for ${file.path}`} className="w-56" disabled={processing}>
													<SelectValue placeholder="Choose a language" />
												</SelectTrigger>

												<SelectContent>
													<SelectGroup>
														{languageChoices.map((choice) => (
															<SelectItem key={choice.value} value={choice.value}>
																{choice.label}
															</SelectItem>
														))}
													</SelectGroup>
												</SelectContent>
											</Select>

											{!file.language && (
												<span className="text-muted-foreground mt-1 block text-xs">
													“{file.detectedLanguage}” is not a project language
												</span>
											)}
										</TableCell>

										<TableCell className="align-top">
											<ImportNamespaceCombobox
												label={`Namespace for ${file.path}`}
												value={mapping.namespace}
												namespaces={namespaces}
												batchNamespaces={batchNamespacesFor(file.path)}
												maxLength={limits.namespaceLength}
												disabled={processing}
												onChange={(namespace) => onMap(file.path, { ...mapping, namespace })}
											/>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				</>
			)}

			<div className="flex justify-end gap-2">
				<Link
					route="projects.show"
					routeParams={{ slug: projectSlug }}
					className={buttonVariants({ variant: 'outline' })}
				>
					Cancel
				</Link>

				{preview === null && files.length > 0 && !processing && (
					<Button type="button" variant="outline" onClick={() => onChoose(files)}>
						Retry reading files
					</Button>
				)}

				<Button
					type="button"
					disabled={!mappable || processing || preview.files.some((file) => !mappings[file.path]?.language)}
					onClick={onPreview}
				>
					{processing ? processingLabel : 'Preview changes'}
				</Button>
			</div>
		</section>
	);
}
