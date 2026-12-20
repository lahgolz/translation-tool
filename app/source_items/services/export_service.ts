import { inject } from '@adonisjs/core';
import string from '@adonisjs/core/helpers/string';
import { ValidationError } from '@vinejs/vine';
import type { Infer } from '@vinejs/vine/types';
import { Zip, ZipDeflate } from 'fflate';

import { DomainEventService } from '#common/services/domain_event_service';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import {
	EXPORT_FORMATS,
	type ExportFormat,
	InvalidStructuredKey,
	namespaceFolder,
	serializeExportDocument,
} from '../lib/translation_file_format.ts';
import { compareText } from '../lib/utils.ts';
import { type ExportDocument, type ExportDocuments, ExportQuery } from '../queries/export_query.ts';
import type { exportTranslationsValidator } from '../validators/export.ts';

export type ExportSelection = Infer<typeof exportTranslationsValidator>;

const MAX_FILENAME_LENGTH = 255;
const ZIP_EXTENSION = '.zip';
const ZIP_CHUNK_BYTES = 65_536;
export const EXPORT_ARCHIVE_MEDIA_TYPE = 'application/zip';

function invalid(field: string, message: string): never {
	throw new ValidationError([{ field, message, rule: 'export' }]);
}

function exportFile(format: ExportFormat, document: ExportDocument) {
	const { namespace, languageCode, entries } = document;
	const folder = namespace ? `${namespaceFolder(namespace)}/` : '';
	const filename = `${folder}${languageCode}.${EXPORT_FORMATS[format].extension}`;

	try {
		return { filename, body: serializeExportDocument({ format, namespace, language: languageCode, entries }) };
	} catch (error) {
		if (error instanceof InvalidStructuredKey) {
			invalid('format', error.message);
		}

		throw error;
	}
}

function addArchiveFile(archive: Zip, { filename, body }: ReturnType<typeof exportFile>) {
	const file = new ZipDeflate(filename);

	archive.add(file);

	for (let offset = 0; offset < body.length; offset += ZIP_CHUNK_BYTES) {
		file.push(body.subarray(offset, offset + ZIP_CHUNK_BYTES), offset + ZIP_CHUNK_BYTES >= body.length);
	}
}

async function packageExport(project: Project, format: ExportFormat, documents: ExportDocuments) {
	if (documents.count === 0) {
		invalid('states', 'No translations match your selection.');
	}

	const chunks: Uint8Array[] = [];
	const archive = new Zip((error, chunk) => {
		if (error) {
			throw error;
		}

		chunks.push(chunk);
	});

	for await (const document of documents.files) {
		const file = exportFile(format, document);

		if (documents.isSingleRoot) {
			return { ...file, contentType: `${EXPORT_FORMATS[format].mediaType}; charset=utf-8` };
		}

		addArchiveFile(archive, file);
	}

	archive.end();

	const projectSlug = string.slug(project.name, { lower: true }).slice(0, MAX_FILENAME_LENGTH - ZIP_EXTENSION.length);
	const filename = projectSlug || `project-${project.id}`;

	return {
		body: Buffer.concat(chunks),
		filename: `${filename}${ZIP_EXTENSION}`,
		contentType: EXPORT_ARCHIVE_MEDIA_TYPE,
	};
}

@inject()
export class ExportService {
	constructor(
		private exportQuery: ExportQuery,
		private domainEvents: DomainEventService,
	) {}

	async download(project: Project, selection: ExportSelection, actor: User) {
		const languages = [...new Set(selection.languages)].toSorted(compareText);
		const namespaces = [...new Set(selection.namespaces.map((namespace) => namespace ?? ''))].toSorted(compareText);

		if (languages.some((code) => project.languages.every((language) => language.languageCode !== code))) {
			invalid('languages', 'Select enabled languages from this project.');
		}

		return this.exportQuery.read(
			project,
			{ namespaces, languages, states: selection.states },
			async (availableNamespaces, documents, transaction) => {
				if (namespaces.some((namespace) => availableNamespaces.every((item) => item.namespace !== namespace))) {
					invalid('namespaces', 'Select namespaces containing active keys in this project.');
				}

				const download = await packageExport(project, selection.format, documents);

				await this.domainEvents.record(
					{
						projectId: project.id,
						actorId: actor.id,
						eventType: 'export.generated',
						entityType: 'project',
						entityId: project.id,
						summary: 'Translation export generated',
						metadata: {
							languages,
							namespaces,
							states: [...new Set(selection.states)].toSorted(compareText),
							format: selection.format,
							fileCount: documents.count,
						},
					},
					transaction,
				);

				return download;
			},
		);
	}
}
