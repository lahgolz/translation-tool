import { inject } from '@adonisjs/core';
import string from '@adonisjs/core/helpers/string';
import { ValidationError } from '@vinejs/vine';
import type { Infer } from '@vinejs/vine/types';
import { zipSync } from 'fflate';
import { stringify } from 'yaml';

import type Project from '#projects/models/project';

import { dictionaryFor, InvalidStructuredKey, namespaceFolder } from '../lib/translation_file_format.ts';
import { compareText } from '../lib/utils.ts';
import { type ExportEntry, ExportQuery } from '../queries/export_query.ts';
import type { exportTranslationsValidator } from '../validators/export.ts';

export type ExportSelection = Infer<typeof exportTranslationsValidator>;

const JSON_INDENT = 2;
const MAX_FILENAME_LENGTH = 255;
const ZIP_EXTENSION = '.zip';

function invalid(field: string, message: string): never {
	throw new ValidationError([{ field, message, rule: 'export' }]);
}

function buildExportFiles(
	entries: ExportEntry[],
	selection: ExportSelection,
	namespaces: string[],
	languages: string[],
	isJson: boolean,
) {
	const sorted = entries.toSorted((a, b) => compareText(a.keyName, b.keyName));
	const groups = Map.groupBy(sorted, (entry) => JSON.stringify([entry.namespace, entry.languageCode]));
	const isStructured = selection.format.startsWith('structured');
	const files: Record<string, Uint8Array> = Object.create(null);

	for (const namespace of namespaces) {
		const folder = namespace ? `${namespaceFolder(namespace)}/` : '';

		for (const language of languages) {
			const group = groups.get(JSON.stringify([namespace, language]));

			if (!group) {
				continue;
			}

			const dictionary = dictionaryFor(
				group.map(({ keyName, text }) => [keyName, text]),
				isStructured,
				namespace,
				language,
			);
			const path = `${folder}${language}.${isJson ? 'json' : 'yaml'}`;

			files[path] = Buffer.from(isJson ? `${JSON.stringify(dictionary, null, JSON_INDENT)}\n` : stringify(dictionary));
		}
	}

	return files;
}

@inject()
export class ExportService {
	constructor(private exportQuery: ExportQuery) {}

	async download(project: Project, selection: ExportSelection) {
		const languages = [...new Set(selection.languages)].toSorted(compareText);
		const namespaces = [...new Set(selection.namespaces.map((namespace) => namespace ?? ''))].toSorted(compareText);
		const availableNamespaces = await this.exportQuery.namespaces(project);

		if (languages.some((code) => project.languages.every((language) => language.languageCode !== code))) {
			invalid('languages', 'Select enabled languages from this project.');
		}

		if (namespaces.some((namespace) => availableNamespaces.every((item) => item.namespace !== namespace))) {
			invalid('namespaces', 'Select namespaces containing active keys in this project.');
		}

		const entries = await this.exportQuery.entries(project, { namespaces, languages, states: selection.states });
		const isJson = selection.format.endsWith('json');
		let files: Record<string, Uint8Array>;

		try {
			files = buildExportFiles(entries, selection, namespaces, languages, isJson);
		} catch (error) {
			if (error instanceof InvalidStructuredKey) {
				invalid('format', error.message);
			}

			throw error;
		}

		const paths = Object.keys(files);

		if (paths.length === 0) {
			invalid('states', 'No translations match your selection.');
		}

		const isSingle = paths.length === 1 && !paths[0].includes('/');
		const contentType = isJson ? 'application/json; charset=utf-8' : 'application/yaml; charset=utf-8';
		const projectSlug = string.slug(project.name, { lower: true }).slice(0, MAX_FILENAME_LENGTH - ZIP_EXTENSION.length);
		const filename = projectSlug || `project-${project.id}`;

		return {
			body: Buffer.from(isSingle ? files[paths[0]] : zipSync(files)),
			filename: isSingle ? paths[0] : `${filename}${ZIP_EXTENSION}`,
			contentType: isSingle ? contentType : 'application/zip',
		};
	}
}
