import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { urlFor } from '@adonisjs/core/services/url_builder';

import ProjectQuery from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import UpdateSourceTextAction from '../actions/update_source_text_action.ts';
import UpdateTranslationAction from '../actions/update_translation_action.ts';
import KeyPolicy from '../policies/key_policy.ts';
import SourceItemQuery from '../queries/source_item_query.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import TranslationTransformer from '../transformers/translation_transformer.ts';
import {
	indexTranslationsValidator,
	updateSourceTextValidator,
	updateTranslationValidator,
} from '../validators/translations.ts';

@inject()
export default class TranslationsController {
	constructor(
		private projectQuery: ProjectQuery,
		private updateSourceTextAction: UpdateSourceTextAction,
		private updateTranslationAction: UpdateTranslationAction,
		private keyPolicy: KeyPolicy,
		private sourceItemQuery: SourceItemQuery,
	) {}

	async index({ params, request, auth, inertia, breadcrumbs }: HttpContext) {
		const user = auth.getUserOrFail();
		const { languages, state = 'active' } = await request.validateUsing(indexTranslationsValidator);
		const project = await this.projectQuery.findBySlug(params.slug);
		const languageCodes = this.sourceItemQuery.languageCodes(project, languages);
		const keys = await this.sourceItemQuery.listKeys(project, state, languageCodes);
		const permissions = await this.keyPolicy.indexPermissions(user, project);

		breadcrumbs.add(project.name, `/projects/${project.slug}`);
		breadcrumbs.add('Translations', `/projects/${project.slug}/translations`);

		return inertia.render('projects/translations/index', {
			project: ProjectTransformer.transform(project),
			languages: languageCodes,
			keys: KeyTranslationsTransformer.transform(keys),
			state,
			breadcrumbs: breadcrumbs.get(),
			canCreate: permissions.canCreate,
			canTrash: permissions.canTrash,
			canRestore: permissions.canArchive || permissions.canTrash,
			canEditSource: permissions.canEditSource,
			editableLanguageCodes:
				permissions.editableLanguageCodes ?? project.languages.map((language) => language.languageCode),
			reviewableLanguageCodes:
				permissions.reviewableLanguageCodes ?? project.languages.map((language) => language.languageCode),
			approvableLanguageCodes:
				permissions.approvableLanguageCodes ?? project.languages.map((language) => language.languageCode),
		});
	}

	async edit({ params, request, auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const sourceMode = params.language === project.defaultLanguage;
		const languages = request.qs().languages;
		const translation = sourceMode
			? (item.translations.at(0) ?? null)
			: await this.sourceItemQuery.findTranslation(item.id, params.language);
		const canEdit = sourceMode
			? await this.keyPolicy.canEditSource(user, project)
			: await this.keyPolicy.canEditTranslation(user, project, params.language);
		const canReview = !sourceMode && (await this.keyPolicy.canReviewTranslation(user, project, params.language));
		const canApprove = !sourceMode && (await this.keyPolicy.canApproveTranslation(user, project, params.language));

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
				canReview,
				canApprove,
			},
			{
				route: 'projects.translations.index',
				params: { slug: project.slug },
				...(languages ? { qs: { languages } } : {}),
			},
		);
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const sourceMode = params.language === project.defaultLanguage;
		const languages = request.qs().languages;
		const indexUrl = urlFor(
			'projects.translations.index',
			{ slug: project.slug },
			{ qs: languages ? { languages } : {} },
		);
		const canEdit = sourceMode
			? await this.keyPolicy.canEditSource(user, project)
			: await this.keyPolicy.canEditTranslation(user, project, params.language);

		if (!canEdit) {
			session.flash(
				'error',
				sourceMode
					? "You don't have permission to edit source text."
					: "You don't have permission to edit this language.",
			);

			return response.redirect().back();
		}

		try {
			if (sourceMode) {
				const { text, minorChange } = await request.validateUsing(updateSourceTextValidator);

				if (text !== (item.translations.at(0)?.text ?? '')) {
					await this.updateSourceTextAction.handle(project, item, text, user, minorChange ?? false);
				}
			} else {
				const { text } = await request.validateUsing(updateTranslationValidator);

				await this.updateTranslationAction.handle(project, item, params.language, text ?? '', user);
			}
		} catch (error) {
			session.flash(
				'error',
				error instanceof Error
					? error.message
					: sourceMode
						? 'Could not update source text'
						: 'Could not update translation',
			);

			return response.redirect().back();
		}

		session.flash('success', sourceMode ? 'Source text updated' : 'Translation updated');

		return response.redirect().toPath(indexUrl);
	}
}
