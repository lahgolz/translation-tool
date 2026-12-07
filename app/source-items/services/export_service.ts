import { inject } from '@adonisjs/core';
import type { Infer } from '@vinejs/vine/types';
import { zipSync } from 'fflate';
import { stringify } from 'yaml';

import type Project from '#projects/models/project';

import type SourceItem from '../models/source_item.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { compareText, dictionaryFor, invalid, namespaceFolder } from '../utils.ts';
import type { exportTranslationsValidator } from '../validators/export.ts';

export type ExportSelection = Infer<typeof exportTranslationsValidator>;

const JSON_INDENT = 2;

function entriesFor(keys: SourceItem[], language: string, states: Set<string>) {
	const entries: [string, string][] = [];

	for (const key of keys) {
		const translation = key.translations.find((item) => item.languageCode === language);

		if (translation && states.has(translation.state)) {
			entries.push([key.keyMetadata.keyName, translation.text]);
		}
	}

	return entries;
}

function buildExportFiles(
	keys: SourceItem[],
	selection: ExportSelection,
	namespaces: string[],
	languages: string[],
	isJson: boolean,
) {
	const sortedKeys = keys.toSorted((a, b) => compareText(a.keyMetadata.keyName, b.keyMetadata.keyName));
	const groups = Map.groupBy(sortedKeys, (key) => key.keyMetadata.namespace);
	const states = new Set<string>(selection.states);
	const isStructured = selection.format.startsWith('structured');
	const files: Record<string, Uint8Array> = Object.create(null);

	for (const namespace of namespaces) {
		const keysInNamespace = groups.get(namespace) ?? [];
		const folder = namespace ? `${namespaceFolder(namespace)}/` : '';

		for (const language of languages) {
			const entries = entriesFor(keysInNamespace, language, states);

			if (entries.length === 0) {
				continue;
			}

			const dictionary = dictionaryFor(entries, isStructured, namespace, language);
			const path = `${folder}${language}.${isJson ? 'json' : 'yaml'}`;

			files[path] = Buffer.from(isJson ? `${JSON.stringify(dictionary, null, JSON_INDENT)}\n` : stringify(dictionary));
		}
	}

	return files;
}

@inject()
export default class ExportService {
	constructor(private sourceItemQuery: SourceItemQuery) {}

	async download(project: Project, selection: ExportSelection) {
		const languages = [...new Set(selection.languages)].toSorted(compareText);
		const namespaces = [...new Set(selection.namespaces.map((namespace) => namespace ?? ''))].toSorted(compareText);
		const availableNamespaces = await this.sourceItemQuery.exportNamespaces(project);

		if (languages.some((code) => project.languages.every((language) => language.languageCode !== code))) {
			invalid('languages', 'Select enabled languages from this project.');
		}

		if (namespaces.some((namespace) => availableNamespaces.every((item) => item.namespace !== namespace))) {
			invalid('namespaces', 'Select namespaces containing active keys in this project.');
		}

		const keys = await this.sourceItemQuery.exportKeys(project, namespaces, languages);
		const isJson = selection.format.endsWith('json');
		const files = buildExportFiles(keys, selection, namespaces, languages, isJson);

		const paths = Object.keys(files);

		if (paths.length === 0) {
			invalid('states', 'No translations match your selection.');
		}

		const isSingle = paths.length === 1 && !paths[0].includes('/');
		const contentType = isJson ? 'application/json; charset=utf-8' : 'application/yaml; charset=utf-8';

		return {
			body: Buffer.from(isSingle ? files[paths[0]] : zipSync(files)),
			filename: isSingle ? paths[0] : `${project.slug}-translations.zip`,
			contentType: isSingle ? contentType : 'application/zip',
		};
	}
}
