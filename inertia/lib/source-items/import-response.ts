import vine from '@vinejs/vine';

import type { Registry } from '#generated/registry/schema';

export type ImportPreview = Registry['projects.import.preview']['types']['response'];
export type ImportMode = ImportPreview['mode'];
export type ImportCounts = ImportPreview['counts'];
export type ImportPreviewRow = ImportPreview['rows'][number];
export type ImportDecision = NonNullable<ImportPreviewRow['decision']>;

type ImportSummary = Registry['projects.import.store']['types']['response'];

function values<T extends string>(options: Record<T, true>): T[] {
	return Object.keys(options) as T[];
}

const count = vine.number({ strict: true }).withoutDecimals().min(0).max(Number.MAX_SAFE_INTEGER);
const counts = vine.object({
	keysCreated: count,
	valuesCreated: count,
	valuesUpdated: count,
	unchanged: count,
	skipped: count,
	conflicts: count,
	invalidations: count,
});

const file = vine.object({
	path: vine.string(),
	format: vine.enum(values<ImportPreview['files'][number]['format']>({ json: true, yaml: true })),
	structure: vine.enum(values<ImportPreview['files'][number]['structure']>({ flat: true, nested: true })),
	entries: count,
	detectedLanguage: vine.string(),
	detectedNamespace: vine.string().nullable(),
	language: vine.string().nullable(),
	namespace: vine.string(),
});

const rejectNullFinalState = vine.createRule((value, _options, field) => {
	if (value !== null && typeof value === 'object' && 'finalState' in value && value.finalState === null) {
		field.report('Invalid final state', 'invalidFinalState', field);
	}
});

const invalidation = vine
	.object({
		language: vine.string(),
		state: vine.string(),
		finalState: vine
			.enum(
				values<NonNullable<ImportPreviewRow['invalidates'][number]['finalState']>>({
					translated: true,
					untranslated: true,
				}),
			)
			.optional(),
	})
	.use(rejectNullFinalState());

const row = vine.object({
	id: vine.string(),
	file: vine.string(),
	namespace: vine.string(),
	keyName: vine.string(),
	language: vine.string(),
	isSource: vine.boolean({ strict: true }),
	newKey: vine.boolean({ strict: true }),
	outcome: vine.enum(
		values<ImportPreviewRow['outcome']>({ create: true, update: true, unchanged: true, skip: true, conflict: true }),
	),
	conflict: vine
		.enum(
			values<NonNullable<ImportPreviewRow['conflict']>>({
				source_changed: true,
				reviewed_changed: true,
				inactive: true,
			}),
		)
		.nullable(),
	decision: vine.enum(values<ImportDecision>({ skip: true, overwrite: true })).nullable(),
	before: vine.string().nullable(),
	after: vine.string(),
	stateBefore: vine.string().nullable(),
	reason: vine.string().nullable(),
	invalidates: vine.array(invalidation),
});

const importError = vine.object({ file: vine.string().nullable(), message: vine.string() });

const previewSchema = vine.object({
	mode: vine.enum(values<ImportMode>({ create_only: true, update_existing: true, upsert: true })),
	token: vine.string().nullable(),
	reviewToken: vine.string().nullable(),
	decisionsReset: vine.boolean({ strict: true }),
	counts,
	files: vine.array(file),
	rows: vine.array(row),
	warnings: vine.array(vine.string()),
	errors: vine.array(importError),
});

const previewValidator = vine.create(previewSchema);
const summaryValidator = vine.create({ importEventId: count, counts });
const stalePreviewValidator = vine.create({ message: vine.string(), preview: previewSchema });

export async function parsePreview(value: unknown): Promise<ImportPreview | null> {
	const [error, result] = await previewValidator.tryValidate(value);

	return error ? null : result;
}

export async function parseImportSummary(value: unknown): Promise<ImportSummary | null> {
	const [error, result] = await summaryValidator.tryValidate(value);

	return error ? null : result;
}

export async function parseStalePreview(value: unknown): Promise<{ message: string; preview: ImportPreview } | null> {
	const [error, result] = await stalePreviewValidator.tryValidate(value);

	return error ? null : result;
}
