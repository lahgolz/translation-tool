import { inject } from '@adonisjs/core';
import encryption from '@adonisjs/core/services/encryption';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { createHash } from 'node:crypto';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import Project from '#projects/models/project';
import type User from '#users/models/user';

import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import {
	type ImportCounts,
	type ImportDecision,
	type ImportMode,
	type ImportPreview,
	type ImportPreviewFile,
	type ImportPreviewRow,
	type ImportSummary,
	REVIEWED_TRANSLATION_STATES,
	type TranslationState,
} from '../types.ts';
import { compareText } from '../utils.ts';
import { DomainEventService } from './domain_event_service.ts';
import {
	IMPORT_LIMITS,
	type ImportFileError,
	type ImportUpload,
	type ParsedImportFile,
	parseImportUploads,
} from './import_parser.ts';
import { SourceItemService } from './source_item_service.ts';
import { TranslationService } from './translation_service.ts';

const BATCH_SIZE = 500;

const TOKEN_PURPOSE = 'translation-import-preview';
const TOKEN_LIFETIME = '15 minutes';

export interface ImportRequest {
	uploads: ImportUpload[];
	mode: ImportMode;
	/**
	Omitted until the user has confirmed the detected file mappings.
	*/
	mappings?: { file: string; language: string | null; namespace?: string | null }[];
	decisions?: { entry: string; decision: ImportDecision }[];
}

interface ExistingKey {
	sourceItem: SourceItem;
	translations: Map<string, Translation>;
}

interface MappedFile {
	file: ParsedImportFile;
	language: string;
	namespace: string;
}

interface PreviewState {
	preview: ImportPreview;
	inputDigest: string;
	snapshotDigest: string;
	canApply: boolean;
	existing: Map<string, ExistingKey>;
}

interface RowContext {
	project: Project;
	mode: ImportMode;
	decisions: Map<string, ImportDecision>;
	errors: ImportFileError[];
}

export class ImportForbiddenError extends Error {}

export class ImportBlockedError extends Error {}

export class ImportTokenError extends Error {}

export class ImportStaleError extends Error {
	constructor(public preview: ImportPreview) {
		super('Translations changed since this preview. Review the refreshed preview before applying.');
	}
}

export function importEntryId(namespace: string, keyName: string, language: string) {
	return JSON.stringify([namespace, keyName, language]);
}

function keyId(namespace: string, keyName: string) {
	return JSON.stringify([namespace, keyName]);
}

function digest(value: unknown) {
	return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function isReviewed(translation: Translation) {
	return REVIEWED_TRANSLATION_STATES.includes(translation.state as TranslationState);
}

function mappingError(
	mapping: NonNullable<ImportRequest['mappings']>[number] | undefined,
	languageCodes: string[],
	namespace: string,
	duplicate: MappedFile | undefined,
) {
	if (!mapping) {
		return 'Confirm the language and namespace for this file.';
	}

	if (!mapping.language || !languageCodes.includes(mapping.language)) {
		return 'Choose a language enabled in this project.';
	}

	if (namespace.length > IMPORT_LIMITS.namespaceLength) {
		return `Namespaces must be ${IMPORT_LIMITS.namespaceLength} characters or fewer.`;
	}

	return duplicate ? `Maps to the same language and namespace as ${duplicate.file.path}.` : null;
}

/**
 * Applies the confirmed language/namespace mappings. Without mappings the files
 * only get detected suggestions, so the user can confirm them first.
 */
function mapFiles(
	parsed: ParsedImportFile[],
	request: ImportRequest,
	languageCodes: string[],
	errors: ImportFileError[],
) {
	const mappings = new Map(request.mappings?.map((mapping) => [mapping.file, mapping]));
	const files: ImportPreviewFile[] = [];
	const mapped: MappedFile[] = [];

	for (const file of parsed) {
		const mapping = mappings.get(file.path);
		const detectedLanguage = languageCodes.includes(file.detectedLanguage) ? file.detectedLanguage : null;
		const language = mapping ? mapping.language : detectedLanguage;
		const namespace = (mapping ? (mapping.namespace ?? '') : (file.detectedNamespace ?? '')).trim();
		const duplicate = mapped.find((item) => item.language === language && item.namespace === namespace);

		files.push({
			path: file.path,
			format: file.format,
			structure: file.structure,
			entries: file.entries.size,
			detectedLanguage: file.detectedLanguage,
			detectedNamespace: file.detectedNamespace,
			language,
			namespace,
		});

		if (!request.mappings) {
			continue;
		}

		const message = mappingError(mapping, languageCodes, namespace, duplicate);

		if (message || !language) {
			errors.push({ file: file.path, message: message ?? 'Choose a language enabled in this project.' });
		} else {
			mapped.push({ file, language, namespace });
		}
	}

	return { files, mapped };
}

function resolveDecision(
	row: ImportPreviewRow,
	conflict: NonNullable<ImportPreviewRow['conflict']>,
	context: RowContext,
) {
	row.conflict = conflict;
	row.decision = context.decisions.get(row.id) ?? null;
	const outcomes = { overwrite: 'update', skip: 'skip' } as const;
	row.outcome = row.decision ? outcomes[row.decision] : 'conflict';
}

function classifyInactive(row: ImportPreviewRow, state: string, context: RowContext, file: string) {
	row.reason = `Key is ${state}`;
	resolveDecision(row, 'inactive', context);

	if (row.decision !== 'overwrite') {
		return;
	}

	row.decision = null;
	row.outcome = 'conflict';
	context.errors.push({
		file,
		message: `"${row.keyName}" is ${state} and can't be overwritten. Skip it, or restore the key and refresh the preview.`,
	});
}

/**
 * Decides what happens to one imported value. Identical text is unchanged;
 * changed source text and reviewed targets need an explicit decision.
 */
function classify(row: ImportPreviewRow, key: ExistingKey | undefined, context: RowContext, file: string) {
	const translation = key?.translations.get(row.language);

	if (!key) {
		if (context.mode === 'update_existing') {
			row.outcome = 'skip';
			row.reason = 'Key does not exist';
		}
	} else if (context.mode === 'create_only') {
		row.outcome = 'skip';
		row.reason = 'Key already exists';
	} else if (key.sourceItem.lifecycleState !== 'active') {
		classifyInactive(row, key.sourceItem.lifecycleState, context, file);
	} else if (translation?.text === row.after) {
		row.outcome = 'unchanged';
	} else if (translation) {
		row.outcome = 'update';

		if (row.isSource || isReviewed(translation)) {
			resolveDecision(row, row.isSource ? 'source_changed' : 'reviewed_changed', context);
		}
	}

	// Shown for unresolved source conflicts too, so the decision can account for it.
	if (key && row.isSource && row.outcome !== 'unchanged' && row.outcome !== 'skip') {
		row.invalidates = key.translations
			.values()
			.filter((item) => item.languageCode !== context.project.defaultLanguage && isReviewed(item))
			.map((item) => ({ language: item.languageCode, state: item.state }))
			.toArray()
			.toSorted((a, b) => compareText(a.language, b.language));
	}
}

function buildRows(mapped: MappedFile[], existing: Map<string, ExistingKey>, context: RowContext) {
	const rows: ImportPreviewRow[] = [];

	for (const { file, language, namespace } of mapped) {
		for (const [keyName, text] of file.entries) {
			const key = existing.get(keyId(namespace, keyName));
			const translation = key?.translations.get(language);
			const row: ImportPreviewRow = {
				id: importEntryId(namespace, keyName, language),
				file: file.path,
				namespace,
				keyName,
				language,
				isSource: language === context.project.defaultLanguage,
				newKey: !key,
				outcome: 'create',
				conflict: null,
				decision: null,
				before: translation?.text ?? null,
				after: text,
				stateBefore: translation?.state ?? null,
				reason: null,
				invalidates: [],
			};

			classify(row, key, context, file.path);
			rows.push(row);
		}
	}

	return rows;
}

function countRows(rows: ImportPreviewRow[]): ImportCounts {
	const count = (outcome: ImportPreviewRow['outcome']) => rows.filter((row) => row.outcome === outcome).length;

	return {
		keysCreated: new Set(
			rows.filter((row) => row.newKey && row.outcome === 'create').map((row) => keyId(row.namespace, row.keyName)),
		).size,
		valuesCreated: count('create'),
		valuesUpdated: count('update'),
		unchanged: count('unchanged'),
		skipped: count('skip'),
		conflicts: count('conflict'),
		invalidations: rows
			.filter((row) => row.outcome === 'create' || row.outcome === 'update')
			.reduce((total, row) => total + row.invalidates.length, 0),
	};
}

function snapshotDigest(
	project: Project,
	languageCodes: string[],
	rows: ImportPreviewRow[],
	existing: Map<string, ExistingKey>,
) {
	const ids = [...new Set(rows.map((row) => keyId(row.namespace, row.keyName)))].toSorted(compareText);

	return digest({
		defaultLanguage: project.defaultLanguage,
		languages: languageCodes,
		keys: ids.map((id) => {
			const key = existing.get(id);

			if (!key) {
				return [id, null];
			}

			const translations = key.translations
				.values()
				.toArray()
				.toSorted((a, b) => compareText(a.languageCode, b.languageCode))
				.map((item) => [item.languageCode, item.versionNumber, item.state]);

			return [id, key.sourceItem.id, key.sourceItem.lifecycleState, translations];
		}),
	});
}

@inject()
export class ImportService {
	constructor(
		private permissionResolver: PermissionResolver,
		private domainEventService: DomainEventService,
		private sourceItemService: SourceItemService,
		private translationService: TranslationService,
	) {}

	async preview(project: Project, actor: User, request: ImportRequest) {
		const state = await this.build(project, actor, request);

		return state.preview;
	}

	async apply(project: Project, actor: User, request: ImportRequest, token: string): Promise<ImportSummary> {
		const allowed = await Promise.all([
			this.permissionResolver.can(actor, 'project.view', project),
			this.permissionResolver.can(actor, 'translation.import', project),
		]);

		if (!allowed.every(Boolean)) {
			throw new ImportForbiddenError("You don't have permission to import translations.");
		}

		return database.transaction(async (transaction) => {
			const lockedProject = await Project.query({ client: transaction })
				.where('id', project.id)
				.preload('languages')
				.forUpdate()
				.firstOrFail();
			const state = await this.build(lockedProject, actor, request, transaction);
			const claims = encryption.decrypt<{ input: string; snapshot: string }>(token, `${TOKEN_PURPOSE}:${project.id}`);

			if (!claims || claims.input !== state.inputDigest) {
				throw new ImportTokenError(
					'This preview has expired or no longer matches your files and settings. Refresh the preview.',
				);
			}

			if (claims.snapshot !== state.snapshotDigest) {
				throw new ImportStaleError(state.preview);
			}

			if (!state.canApply) {
				const { errors, counts } = state.preview;

				throw new ImportBlockedError(
					errors.length > 0 || counts.conflicts > 0
						? 'Resolve every error and conflict before applying the import.'
						: 'Nothing to import: every entry is unchanged or skipped.',
				);
			}

			return this.write(lockedProject, actor, state, transaction);
		});
	}

	private async write(
		project: Project,
		actor: User,
		{ preview, existing }: PreviewState,
		transaction: TransactionClientContract,
	): Promise<ImportSummary> {
		const event = await this.domainEventService.record(
			{
				projectId: project.id,
				actorId: actor.id,
				eventType: 'import.completed',
				entityType: 'project',
				entityId: project.id,
				summary: 'Import completed',
				metadata: {},
			},
			transaction,
		);
		const attribution = { importEventId: event.id };
		const sourceItems = new Map([...existing].map(([id, key]) => [id, key.sourceItem]));
		const writes = preview.rows.filter((row) => row.outcome === 'create' || row.outcome === 'update');
		const sourceTexts = new Map(
			writes.filter((row) => row.isSource).map((row) => [keyId(row.namespace, row.keyName), row.after]),
		);
		const sourceItemFor = (row: ImportPreviewRow) => {
			const sourceItem = sourceItems.get(keyId(row.namespace, row.keyName));

			if (!sourceItem) {
				throw new Error(`Key "${row.keyName}" was not found.`);
			}

			return sourceItem;
		};

		const newKeys = new Map(writes.filter((row) => row.newKey).map((row) => [keyId(row.namespace, row.keyName), row]))
			.values()
			.toArray();
		const created = await this.sourceItemService.createKeys(
			project,
			newKeys.map((row) => ({
				keyName: row.keyName,
				namespace: row.namespace,
				sourceText: sourceTexts.get(keyId(row.namespace, row.keyName)) ?? '',
			})),
			actor,
			transaction,
			attribution,
		);

		for (const [index, row] of newKeys.entries()) {
			sourceItems.set(keyId(row.namespace, row.keyName), created[index]);
		}

		await this.sourceItemService.updateSourceTexts(
			project,
			writes
				.filter((row) => row.isSource && !row.newKey)
				.map((row) => ({ sourceItemId: sourceItemFor(row).id, text: row.after, minorChange: false })),
			actor,
			transaction,
			attribution,
		);
		await this.translationService.updateMany(
			project,
			writes
				.filter((row) => !row.isSource)
				.map((row) => ({ sourceItemId: sourceItemFor(row).id, languageCode: row.language, text: row.after })),
			actor,
			transaction,
			attribution,
		);

		const { counts } = preview;

		event.summary = `Import completed: ${counts.keysCreated} keys created, ${counts.valuesCreated} values created, ${counts.valuesUpdated} values updated`;
		event.metadata = {
			files: preview.files.map((file) => file.path),
			mappings: preview.files.map((file) => ({ file: file.path, language: file.language, namespace: file.namespace })),
			mode: preview.mode,
			decisions: preview.rows
				.filter((row) => row.conflict)
				.map((row) => ({ entry: row.id, conflict: row.conflict, decision: row.decision })),
			counts,
		};

		await event.useTransaction(transaction).save();

		return { importEventId: event.id, counts };
	}

	private async build(
		project: Project,
		actor: User,
		request: ImportRequest,
		transaction?: TransactionClientContract,
	): Promise<PreviewState> {
		const parsed = parseImportUploads(request.uploads);
		const errors = [...parsed.errors];
		const languageCodes = project.languages.map((language) => language.languageCode).toSorted(compareText);
		const { files, mapped } = mapFiles(parsed.files, request, languageCodes, errors);
		const existing = await this.loadExisting(project, mapped, transaction);
		const decisions = new Map(request.decisions?.map((item) => [item.entry, item.decision]));
		const rows = buildRows(mapped, existing, { project, mode: request.mode, decisions, errors });
		const counts = countRows(rows);
		const hasChanges = counts.keysCreated + counts.valuesCreated + counts.valuesUpdated > 0;
		const warnings = rows
			.filter((row) => row.invalidates.length > 0)
			.map(
				(row) =>
					`Overwriting the source of "${row.keyName}" marks ${row.invalidates.length} reviewed or approved translation${row.invalidates.length === 1 ? '' : 's'} as outdated.`,
			);

		if (!hasChanges && request.mappings && errors.length === 0 && counts.conflicts === 0) {
			warnings.push('Nothing to import: every entry is unchanged or skipped.');
		}

		const inputDigest = digest({
			actor: actor.id,
			project: project.id,
			files: parsed.files.map((file) => [file.path, file.digest]),
			mappings: files.map((file) => [file.path, file.language, file.namespace]),
			mode: request.mode,
			decisions: [...decisions].toSorted(([left], [right]) => compareText(left, right)),
		});
		const snapshot = snapshotDigest(project, languageCodes, rows, existing);
		const canApply = Boolean(request.mappings) && errors.length === 0 && counts.conflicts === 0 && hasChanges;
		const token = canApply
			? encryption.encrypt({ input: inputDigest, snapshot }, TOKEN_LIFETIME, `${TOKEN_PURPOSE}:${project.id}`)
			: null;

		return {
			preview: { mode: request.mode, files, rows, errors, warnings, counts, token },
			inputDigest,
			snapshotDigest: snapshot,
			canApply,
			existing,
		};
	}

	private async loadExisting(project: Project, mapped: MappedFile[], transaction?: TransactionClientContract) {
		const wanted = new Set(
			mapped.flatMap(({ file, namespace }) =>
				file.entries
					.keys()
					.map((name) => keyId(namespace, name))
					.toArray(),
			),
		);
		const namespaces = [...new Set(mapped.map((item) => item.namespace))];
		const names = [...new Set(mapped.flatMap(({ file }) => file.entries.keys().toArray()))];
		const matches: KeyMetadata[] = [];

		for (let index = 0; index < names.length; index += BATCH_SIZE) {
			const metadata = await KeyMetadata.query({ client: transaction })
				.where('projectId', project.id)
				.whereIn('namespace', namespaces)
				.whereIn('keyName', names.slice(index, index + BATCH_SIZE));

			matches.push(...metadata.filter((item) => wanted.has(keyId(item.namespace, item.keyName))));
		}

		const sourceItemIds = matches.map((item) => item.sourceItemId).toSorted((a, b) => a - b);
		const sourceItems = new Map<number, SourceItem>();
		const translations = new Map<number, Map<string, Translation>>();

		for (let index = 0; index < sourceItemIds.length; index += BATCH_SIZE) {
			const ids = sourceItemIds.slice(index, index + BATCH_SIZE);
			const itemQuery = SourceItem.query({ client: transaction }).whereIn('id', ids).orderBy('id');
			const translationQuery = Translation.query({ client: transaction })
				.whereIn('sourceItemId', ids)
				.orderBy('sourceItemId')
				.orderBy('id');

			if (transaction) {
				itemQuery.forUpdate();
				translationQuery.forUpdate();
			}

			const items = await itemQuery;

			for (const item of items) {
				sourceItems.set(item.id, item);
			}

			const batchTranslations = await translationQuery;

			for (const translation of batchTranslations) {
				const languages = translations.get(translation.sourceItemId) ?? new Map<string, Translation>();

				languages.set(translation.languageCode, translation);
				translations.set(translation.sourceItemId, languages);
			}
		}

		const existing = new Map<string, ExistingKey>();

		for (const keyMetadata of matches) {
			const sourceItem = sourceItems.get(keyMetadata.sourceItemId);

			if (sourceItem) {
				existing.set(keyId(keyMetadata.namespace, keyMetadata.keyName), {
					sourceItem,
					translations: translations.get(keyMetadata.sourceItemId) ?? new Map(),
				});
			}
		}

		return existing;
	}
}

export default ImportService;
