import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { ProjectQuery } from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { ExportQuery } from '../queries/export_query.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { ExportService } from '../services/export_service.ts';
import ExportNamespaceTransformer from '../transformers/export_namespace_transformer.ts';
import { REVIEWED_TRANSLATION_STATES, TRANSLATION_STATES } from '../types.ts';
import { exportTranslationsValidator } from '../validators/export.ts';
import { indexTranslationsValidator } from '../validators/translations.ts';

@inject()
export default class ExportsController {
	constructor(
		private projectQuery: ProjectQuery,
		private sourceItemQuery: SourceItemQuery,
		private exportQuery: ExportQuery,
		private exportService: ExportService,
	) {}

	async create({ params, request, inertia }: HttpContext) {
		const { languages: requested } = await request.validateUsing(indexTranslationsValidator);
		const project = await this.projectQuery.findById(params.projectId);
		const languages = this.sourceItemQuery.languageCodes(project, requested);
		const namespaces = await this.exportQuery.namespaces(project);

		return inertia.modal(
			'projects/export',
			{
				project: ProjectTransformer.transform(project),
				languages,
				namespaces: ExportNamespaceTransformer.transform(namespaces),
				stateOptions: [...TRANSLATION_STATES],
				defaultStates: [...REVIEWED_TRANSLATION_STATES],
			},
			{
				route: 'projects.show',
				params: { projectId: project.id },
			},
		);
	}

	async store({ params, request, response }: HttpContext) {
		const selection = await request.validateUsing(exportTranslationsValidator);
		const project = await this.projectQuery.findById(params.projectId);
		const download = await this.exportService.download(project, selection);

		return response
			.header('Content-Type', download.contentType)
			.header('Content-Disposition', `attachment; filename="${download.filename}"`)
			.header('Cache-Control', 'no-store')
			.send(download.body);
	}
}
