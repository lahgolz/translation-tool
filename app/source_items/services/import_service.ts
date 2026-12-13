import { inject } from '@adonisjs/core';
import encryption from '@adonisjs/core/services/encryption';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { createHash } from 'node:crypto';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import Project from '#projects/models/project';
import type User from '#users/models/user';

import type { ImportDecision, ImportMode, ImportPreview, ImportPreviewFile, ImportSummary } from '../lib/types.ts';
import { compareText } from '../lib/utils.ts';
import KeyMetadata from '../models/key_metadata.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import { DomainEventService } from './domain_event_service.ts';
import {
	IMPORT_LIMITS,
	type ImportFileError,
	type ImportUpload,
	type ParsedImportFile,
	parseImportUploads,
} from './import_parser.ts';
import { type ExistingImportKey, importKeyId, type MappedImportFile, planImport } from './import_plan.ts';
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

type ImportPlan = ReturnType<typeof planImport>;

export class ImportForbiddenError extends Error {}

export class ImportBlockedError extends Error {}

export class ImportTokenError extends Error {
	constructor() {
		super('This preview has expired or no longer matches your files and settings. Refresh the preview.');
	}
}

export class ImportStaleError extends Error {
	constructor(public preview: ImportPreview) {
		super('Translations changed since this preview. Review the refreshed preview before applying.');
	}
}

export { importEntryId } from './import_plan.ts';

function digest(value: unknown) {
	return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function mappingError(
	mapping: NonNullable<ImportRequest['mappings']>[number] | undefined,
	languageCodes: string[],
	namespace: string,
	duplicate: MappedImportFile | undefined,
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

function mapFiles(
	parsed: ParsedImportFile[],
	request: ImportRequest,
	languageCodes: string[],
	errors: ImportFileError[],
) {
	const mappings = new Map(request.mappings?.map((mapping) => [mapping.file, mapping]));
	const files: ImportPreviewFile[] = [];
	const mapped: MappedImportFile[] = [];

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

function snapshotDigest(
	project: Project,
	languageCodes: string[],
	mapped: MappedImportFile[],
	existing: Map<string, ExistingImportKey>,
) {
	const ids = [
		...new Set(
			mapped.flatMap(({ file, namespace }) =>
				file.entries
					.keys()
					.map((keyName) => importKeyId(namespace, keyName))
					.toArray(),
			),
		),
	].toSorted(compareText);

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
		const state = await this.build(project, actor, request, parseImportUploads(request.uploads));

		return state.preview;
	}

	async apply(project: Project, actor: User, request: ImportRequest, token: string): Promise<ImportSummary> {
		await this.authorizeApply(project, actor);

		const claims = encryption.decrypt<{ input: string; snapshot: string }>(token, `${TOKEN_PURPOSE}:${project.id}`);

		if (!claims) {
			throw new ImportTokenError();
		}

		const parsed = parseImportUploads(request.uploads);

		return database.transaction(async (transaction) => {
			const lockedProject = await Project.query({ client: transaction })
				.where('id', project.id)
				.preload('languages')
				.forUpdate()
				.firstOrFail();
			const state = await this.build(lockedProject, actor, request, parsed, { transaction, claims });

			await this.authorizeApply(lockedProject, actor, transaction);

			if (state.isStale) {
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

	private async authorizeApply(project: Project, actor: User, transaction?: TransactionClientContract) {
		const slugs = await this.permissionResolver.permissionSlugs(actor, project, transaction);

		if (slugs !== 'all' && (!slugs.has(PERMISSION.ViewProject) || !slugs.has(PERMISSION.ImportTranslations))) {
			throw new ImportForbiddenError("You don't have permission to import translations.");
		}
	}

	private async write(
		project: Project,
		actor: User,
		{ preview, plan }: { preview: ImportPreview; plan: ImportPlan },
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
		const createdIds = new Map<string, number>();
		const created = await this.sourceItemService.createKeys(
			project,
			plan.newKeys.values().toArray(),
			actor,
			transaction,
			attribution,
		);

		for (const [index, key] of plan.newKeys.keys().toArray().entries()) {
			createdIds.set(key, created[index].id);
		}

		await this.sourceItemService.updateSourceTexts(project, plan.sourceChanges, actor, transaction, attribution);

		const enrichedTargets = plan.targets.map(({ key, sourceItemId: existingId, ...target }) => {
			const sourceItemId = existingId ?? createdIds.get(key);

			if (sourceItemId === undefined) {
				throw new Error(`Source item for ${key} was not found.`);
			}

			return { ...target, sourceItemId };
		});

		await this.translationService.updateMany(project, enrichedTargets, actor, transaction, attribution);

		const { counts } = preview;

		event.summary = `Import completed: ${counts.keysCreated} keys created, ${counts.valuesCreated} values created, ${counts.valuesUpdated} values updated`;
		event.metadata = {
			files: preview.files.map((file) => file.path),
			mappings: preview.files.map((file) => ({ file: file.path, language: file.language, namespace: file.namespace })),
			mode: preview.mode,
			decisions: plan.rows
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
		parsed: ReturnType<typeof parseImportUploads>,
		apply?: { transaction: TransactionClientContract; claims: { input: string; snapshot: string } },
	) {
		const errors = [...parsed.errors];
		const languageCodes = project.languages.map((language) => language.languageCode).toSorted(compareText);
		const { files, mapped } = mapFiles(parsed.files, request, languageCodes, errors);
		const decisions = new Map(request.decisions?.map((item) => [item.entry, item.decision]));
		const input = {
			actor: actor.id,
			project: project.id,
			files: parsed.files.map((file) => [file.path, file.digest]),
			mappings: files.map((file) => [file.path, file.language, file.namespace]),
			mode: request.mode,
			decisions: [...decisions].toSorted(([left], [right]) => compareText(left, right)),
		};
		const inputDigest = digest(input);

		if (apply && apply.claims.input !== inputDigest) {
			throw new ImportTokenError();
		}

		const existing = await this.loadExisting(project, mapped, apply?.transaction);
		const snapshot = snapshotDigest(project, languageCodes, mapped, existing);
		const isStale = Boolean(apply && apply.claims.snapshot !== snapshot);
		const plan = planImport(mapped, existing, {
			defaultLanguage: project.defaultLanguage,
			mode: request.mode,
			decisions: isStale ? new Map() : decisions,
			errors,
		});
		const { rows, counts, warnings } = plan;
		const hasChanges = counts.keysCreated + counts.valuesCreated + counts.valuesUpdated > 0;

		if (!hasChanges && request.mappings && errors.length === 0 && counts.conflicts === 0) {
			warnings.push('Nothing to import: every entry is unchanged or skipped.');
		}

		const canApply = Boolean(request.mappings) && errors.length === 0 && counts.conflicts === 0 && hasChanges;
		const token =
			canApply && (!apply || isStale)
				? encryption.encrypt(
						{ input: isStale ? digest({ ...input, decisions: [] }) : inputDigest, snapshot },
						TOKEN_LIFETIME,
						`${TOKEN_PURPOSE}:${project.id}`,
					)
				: null;
		const preview = { mode: request.mode, files, rows, errors, warnings, counts, token };

		return { preview, plan, canApply, isStale };
	}

	private async loadExisting(project: Project, mapped: MappedImportFile[], transaction?: TransactionClientContract) {
		const wanted = new Set(
			mapped.flatMap(({ file, namespace }) =>
				file.entries
					.keys()
					.map((name) => importKeyId(namespace, name))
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

			matches.push(...metadata.filter((item) => wanted.has(importKeyId(item.namespace, item.keyName))));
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

		const existing = new Map<string, ExistingImportKey>();

		for (const keyMetadata of matches) {
			const sourceItem = sourceItems.get(keyMetadata.sourceItemId);

			if (sourceItem) {
				existing.set(importKeyId(keyMetadata.namespace, keyMetadata.keyName), {
					sourceItem,
					translations: translations.get(keyMetadata.sourceItemId) ?? new Map(),
				});
			}
		}

		return existing;
	}
}

export default ImportService;
