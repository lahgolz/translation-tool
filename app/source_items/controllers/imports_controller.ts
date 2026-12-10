import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { ValidationError } from '@vinejs/vine';
import { readFile } from 'node:fs/promises';

import { ProjectQuery } from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { ExportQuery } from '../queries/export_query.ts';
import { IMPORT_LIMITS } from '../services/import_parser.ts';
import {
	ImportService,
	ImportBlockedError,
	ImportForbiddenError,
	ImportStaleError,
	ImportTokenError,
	type ImportRequest,
} from '../services/import_service.ts';
import ExportNamespaceTransformer from '../transformers/export_namespace_transformer.ts';
import { importSettingsValidator, importUploadValidator } from '../validators/import.ts';

function invalid(field: string, message: string): never {
	throw new ValidationError([{ field, message, rule: 'import' }]);
}

@inject()
export default class ImportsController {
	constructor(
		private projectQuery: ProjectQuery,
		private exportQuery: ExportQuery,
		private importService: ImportService,
	) {}

	async create({ params, inertia, breadcrumbs }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId);
		const namespaces = await this.exportQuery.namespaces(project);

		breadcrumbs.add(project.name, `/projects/${project.id}`);
		breadcrumbs.add('Import', `/projects/${project.id}/import`);

		return inertia.render('projects/import', {
			project: ProjectTransformer.transform(project),
			breadcrumbs: breadcrumbs.get(),
			namespaces: ExportNamespaceTransformer.transform(namespaces),
			limits: {
				uploadBytes: IMPORT_LIMITS.uploadBytes,
				files: IMPORT_LIMITS.files,
				entries: IMPORT_LIMITS.entries,
				namespaceLength: IMPORT_LIMITS.namespaceLength,
			},
		});
	}

	async preview({ params, request, auth }: HttpContext) {
		const { importRequest } = await this.readRequest(request);
		const project = await this.projectQuery.findById(params.projectId);

		return this.importService.preview(project, auth.getUserOrFail(), importRequest);
	}

	async store({ params, request, response, auth }: HttpContext) {
		const { importRequest, token } = await this.readRequest(request);
		const project = await this.projectQuery.findById(params.projectId);

		if (!token) {
			invalid('token', 'Preview the import before applying it.');
		}

		try {
			return await this.importService.apply(project, auth.getUserOrFail(), importRequest, token);
		} catch (error) {
			if (error instanceof ImportStaleError) {
				return response.conflict({ message: error.message, preview: error.preview });
			}

			if (error instanceof ImportForbiddenError) {
				return response.forbidden({ message: error.message });
			}

			if (error instanceof ImportTokenError || error instanceof ImportBlockedError) {
				return response.unprocessableEntity({ message: error.message });
			}

			throw error;
		}
	}

	private async readRequest(request: HttpContext['request']) {
		const { files, settings, token } = await request.validateUsing(importUploadValidator);
		let raw: unknown;

		try {
			raw = JSON.parse(settings);
		} catch {
			invalid('settings', 'Import settings are malformed.');
		}

		const { mode, mappings, decisions } = await importSettingsValidator.validate(raw);
		const uploads = await Promise.all(
			files.map(async (file) => {
				if (!file.tmpPath) {
					invalid('files', `${file.clientName} could not be uploaded.`);
				}

				return { name: file.clientName, bytes: await readFile(file.tmpPath) };
			}),
		);
		const importRequest: ImportRequest = { uploads, mode, mappings, decisions };

		return { importRequest, token };
	}
}
