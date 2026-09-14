import type { HttpContext } from '@adonisjs/core/http';
import { urlFor } from '@adonisjs/core/services/url_builder';

import permissionResolver from '#memberships/services/permission_resolver';
import Project from '#projects/models/project';
import ProjectTransformer from '#projects/transformers/project_transformer';

import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import sourceItemService from '../services/source_item_service.ts';
import translationService from '../services/translation_service.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import TranslationTransformer from '../transformers/translation_transformer.ts';
import {
	indexTranslationsValidator,
	updateSourceTextValidator,
	updateTranslationValidator,
} from '../validators/translations.ts';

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

		const [canCreate, canArchive, canTrash, canEditSource] = await Promise.all([
			permissionResolver.can(user, 'key.create', project),
			permissionResolver.can(user, 'source_item.archive', project),
			permissionResolver.can(user, 'source_item.delete', project),
			permissionResolver.can(user, 'source_item.update', project),
		]);
		const editableLanguageCodes = await permissionResolver.languagesFor(user, 'translation.update', project);

		return inertia.render('projects/translations/index', {
			project: ProjectTransformer.transform(project),
			languages: languageCodes,
			keys: KeyTranslationsTransformer.transform(keys),
			state,
			breadcrumbs: breadcrumbs.get(),
			canCreate,
			canTrash,
			canRestore: canArchive || canTrash,
			canEditSource,
			editableLanguageCodes: editableLanguageCodes ?? projectLanguageCodes,
		});
	}

	async edit({ params, request, auth, inertia }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);
		const sourceMode = params.language === project.defaultLanguage;
		const languages = request.qs().languages;
		const translation = sourceMode
			? (item.translations.at(0) ?? null)
			: ((await Translation.query().where('sourceItemId', item.id).andWhere('languageCode', params.language).first()) ??
				null);
		const canEdit = sourceMode
			? await permissionResolver.can(user, 'source_item.update', project)
			: await permissionResolver.canForLanguage(user, 'translation.update', project, params.language);

		return inertia.modal(
			'projects/translations/edit',
			{
				project: ProjectTransformer.transform(project),
				keyItem: KeyTransformer.transform(item),
				translation: TranslationTransformer.transform(translation),
				languageCode: params.language,
				languages,
				readOnly: item.lifecycleState !== 'active',
				sourceMode,
				canEdit,
			},
			{
				route: 'projects.translations.index',
				params: { slug: project.slug },
				...(request.qs().languages ? { qs: { languages: request.qs().languages } } : {}),
			},
		);
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);
		const sourceMode = params.language === project.defaultLanguage;
		const languages = request.qs().languages;
		const indexUrl = urlFor(
			'projects.translations.index',
			{ slug: project.slug },
			{ qs: languages ? { languages } : {} },
		);

		if (
			!(sourceMode
				? await permissionResolver.can(user, 'source_item.update', project)
				: await permissionResolver.canForLanguage(user, 'translation.update', project, params.language))
		) {
			session.flash(
				'error',
				sourceMode
					? "You don't have permission to edit source text."
					: "You don't have permission to edit this language.",
			);

			return response.redirect().back();
		}

		if (sourceMode) {
			const { text, minorChange } = await request.validateUsing(updateSourceTextValidator);

			try {
				if (text !== (item.translations.at(0)?.text ?? '')) {
					await sourceItemService.updateSourceText(project, item, text, user, {
						minorChange: minorChange ?? false,
					});
				}
			} catch (error) {
				session.flash('error', error instanceof Error ? error.message : 'Could not update source text');

				return response.redirect().back();
			}

			session.flash('success', 'Source text updated');

			return response.redirect().toPath(indexUrl);
		}

		const { text } = await request.validateUsing(updateTranslationValidator);

		try {
			await translationService.update(project, item, params.language, text, user);
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not update translation');

			return response.redirect().back();
		}

		session.flash('success', 'Translation updated');

		return response.redirect().toPath(indexUrl);
	}

	private async resolveProject(slug: string) {
		return Project.query().where('slug', slug).preload('languages').firstOrFail();
	}

	private async findKey(project: Project, id: string | number) {
		return SourceItem.query()
			.where('projectId', project.id)
			.andWhere('id', id)
			.andWhere('type', 'key')
			.preload('keyMetadata')
			.preload('translations', (query) => query.where('languageCode', project.defaultLanguage))
			.firstOrFail();
	}
}
