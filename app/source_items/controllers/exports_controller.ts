import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { projectForRequest } from '#permissions/middleware/project_scope';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { selectEditorLanguages } from '../lib/editor_languages.ts';
import { DEFAULT_EXPORT_FORMAT, EXPORT_FORMAT_OPTIONS } from '../lib/translation_file_format.ts';
import { REVIEWED_TRANSLATION_STATES, TRANSLATION_STATES } from '../lib/types.ts';
import { ExportQuery } from '../queries/export_query.ts';
import { EXPORT_ARCHIVE_MEDIA_TYPE, ExportService } from '../services/export_service.ts';
import ExportNamespaceTransformer from '../transformers/export_namespace_transformer.ts';
import { exportTranslationsValidator } from '../validators/export.ts';
import { indexTranslationsValidator } from '../validators/translations.ts';

@inject()
export default class ExportsController {
	constructor(
		private exportQuery: ExportQuery,
		private exportService: ExportService,
	) {}

	async create(context: HttpContext) {
		const { request, inertia } = context;
		const { languages: requested } = await request.validateUsing(indexTranslationsValidator);
		const project = await projectForRequest(context);
		const languages = selectEditorLanguages(
			project.languages.map(({ languageCode }) => languageCode),
			requested,
		);
		const namespaces = await this.exportQuery.namespaces(project);

		return inertia.modal(
			'projects/export',
			{
				project: ProjectTransformer.transform(project),
				languages,
				namespaces: ExportNamespaceTransformer.transform(namespaces),
				stateOptions: [...TRANSLATION_STATES],
				defaultStates: [...REVIEWED_TRANSLATION_STATES],
				formatOptions: EXPORT_FORMAT_OPTIONS,
				defaultFormat: DEFAULT_EXPORT_FORMAT,
				archiveMediaType: EXPORT_ARCHIVE_MEDIA_TYPE,
			},
			{
				route: 'projects.show',
				params: { projectId: project.id },
			},
		);
	}

	async store(context: HttpContext) {
		const { request, auth, response } = context;
		const selection = await request.validateUsing(exportTranslationsValidator);
		const project = await projectForRequest(context);
		const user = auth.getUserOrFail();
		const download = await this.exportService.download(project, selection, user);

		return response
			.header('Content-Type', download.contentType)
			.header('Content-Disposition', `attachment; filename="${download.filename}"`)
			.header('Cache-Control', 'no-store')
			.send(download.body);
	}
}
