import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { ValidationError } from '@vinejs/vine';
import { readFile } from 'node:fs/promises';

import { projectForRequest } from '#permissions/middleware/project_scope';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { IMPORT_LIMITS, uploadBudgetError } from '../lib/import_files.ts';
import { ExportQuery } from '../queries/export_query.ts';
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
		private exportQuery: ExportQuery,
		private importService: ImportService,
	) {}

	async create(context: HttpContext) {
		const { inertia, breadcrumbs } = context;
		const project = await projectForRequest(context);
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

	async preview(context: HttpContext) {
		const { request, auth } = context;
		const { importRequest } = await this.readRequest(request);
		const project = await projectForRequest(context);

		return this.importService.preview(project, auth.getUserOrFail(), importRequest);
	}

	async store(context: HttpContext) {
		const { request, response, auth } = context;
		const { importRequest, token } = await this.readRequest(request);
		const project = await projectForRequest(context);

		if (!token) {
			invalid('token', 'Preview the import before applying it.');
		}

		try {
			return await this.importService.apply({ project, actor: auth.getUserOrFail(), request: importRequest, token });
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
		const budgetError = uploadBudgetError(
			files.length,
			files.reduce((total, file) => total + file.size, 0),
		);

		if (budgetError) {
			invalid('files', budgetError);
		}

		let raw: unknown;

		try {
			raw = JSON.parse(settings);
		} catch {
			invalid('settings', 'Import settings are malformed.');
		}

		const { mode, mappings, decisions, reviewToken } = await importSettingsValidator.validate(raw);
		const uploads = await Promise.all(
			files.map(async (file) => {
				if (!file.tmpPath) {
					invalid('files', `${file.clientName} could not be uploaded.`);
				}

				return { name: file.clientName, bytes: await readFile(file.tmpPath) };
			}),
		);
		const importRequest: ImportRequest = { uploads, mode, mappings, decisions, reviewToken };

		return { importRequest, token };
	}
}
