import { inject } from '@adonisjs/core';
import type { Infer } from '@vinejs/vine/types';
import { zipSync } from 'fflate';
import { stringify } from 'yaml';

import type Project from '#projects/models/project';

import SourceItemQuery from '../queries/source_item_query.ts';
import { dictionaryFor, invalid, namespaceFolder } from '../utils.ts';
import type { exportTranslationsValidator } from '../validators/exports.ts';

export type ExportSelection = Infer<typeof exportTranslationsValidator>;

@inject()
export default class ExportService {
	constructor(private sourceItemQuery: SourceItemQuery) {}

	async download(project: Project, selection: ExportSelection) {
		const languages = [...new Set(selection.languages)].toSorted();
		const namespaces = [...new Set(selection.namespaces.map((namespace) => namespace ?? ''))].toSorted();
		const availableNamespaces = await this.sourceItemQuery.exportNamespaces(project);

		if (languages.some((code) => !project.languages.some((language) => language.languageCode === code))) {
			invalid('languages', 'Select enabled languages from this project.');
		}

		if (namespaces.some((namespace) => !availableNamespaces.some((item) => item.namespace === namespace))) {
			invalid('namespaces', 'Select namespaces containing active keys in this project.');
		}

		const keys = await this.sourceItemQuery.exportKeys(project, namespaces, languages);
		const sortedKeys = keys.toSorted((a, b) => {
			const left = a.keyMetadata.keyName;
			const right = b.keyMetadata.keyName;

			return left < right ? -1 : left > right ? 1 : 0;
		});
		const groups = Map.groupBy(sortedKeys, (key) => key.keyMetadata.namespace);
		const states = new Set<string>(selection.states);
		const structured = selection.format.startsWith('structured');
		const json = selection.format.endsWith('json');
		const files: Record<string, Uint8Array> = Object.create(null);

		for (const namespace of namespaces) {
			for (const language of languages) {
				const entries: [string, string][] = [];

				for (const key of groups.get(namespace) ?? []) {
					const translation = key.translations.find((item) => item.languageCode === language);

					if (translation && states.has(translation.state)) {
						entries.push([key.keyMetadata.keyName, translation.text]);
					}
				}

				if (entries.length === 0) {
					continue;
				}

				const dictionary = dictionaryFor(entries, structured, namespace, language);
				const path = `${namespace ? `${namespaceFolder(namespace)}/` : ''}${language}.${json ? 'json' : 'yaml'}`;

				files[path] = Buffer.from(json ? `${JSON.stringify(dictionary, null, 2)}\n` : stringify(dictionary));
			}
		}

		const paths = Object.keys(files);

		if (paths.length === 0) {
			invalid('states', 'No translations match your selection.');
		}

		const single = paths.length === 1 && !paths[0].includes('/');
		const contentType = json ? 'application/json; charset=utf-8' : 'application/yaml; charset=utf-8';

		return {
			body: Buffer.from(single ? files[paths[0]] : zipSync(files)),
			filename: single ? paths[0] : `${project.slug}-translations.zip`,
			contentType: single ? contentType : 'application/zip',
		};
	}
}
