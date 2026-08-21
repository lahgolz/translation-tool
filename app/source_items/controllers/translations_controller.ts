import type { HttpContext } from '@adonisjs/core/http';

import permissionResolver from '#memberships/services/permission_resolver';
import Project from '#projects/models/project';
import ProjectTransformer from '#projects/transformers/project_transformer';

import SourceItem from '../models/source_item.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import { indexTranslationsValidator } from '../validators/translations.ts';

export default class TranslationsController {
	async index({ params, request, auth, inertia, breadcrumbs }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).preload('languages').firstOrFail();
		const user = auth.getUserOrFail();

		const { languages, state = 'active' } = await request.validateUsing(indexTranslationsValidator);
		const projectLanguageCodes = project.languages.map((language) => language.languageCode);

		const requestedCodes = [
			...new Set(
				(languages ?? '')
					.split(',')
					.map((code) => code.trim())
					.filter(Boolean),
			),
		].filter((code) => projectLanguageCodes.includes(code));

		const languageCodes = requestedCodes.length > 0 ? requestedCodes : projectLanguageCodes;

		const keys = await SourceItem.query()
			.where('projectId', project.id)
			.andWhere('type', 'key')
			.andWhere('lifecycleState', state)
			.preload('keyMetadata')
			.preload('translations', (query) => query.whereIn('languageCode', languageCodes))
			.orderBy('id', 'desc');

		breadcrumbs.add(project.name, `/projects/${project.slug}`);
		breadcrumbs.add('Translations', `/projects/${project.slug}/translations`);

		const [canCreate, canArchive, canTrash] = await Promise.all([
			permissionResolver.can(user, 'key.create', project),
			permissionResolver.can(user, 'source_item.archive', project),
			permissionResolver.can(user, 'source_item.delete', project),
		]);

		return inertia.render('projects/translations/index', {
			project: ProjectTransformer.transform(project),
			languages: languageCodes,
			keys: KeyTranslationsTransformer.transform(keys),
			state,
			breadcrumbs: breadcrumbs.get(),
			canCreate,
			canTrash,
			canRestore: canArchive || canTrash,
		});
	}
}
