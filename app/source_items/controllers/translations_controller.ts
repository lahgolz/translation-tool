import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { ProjectQuery } from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { SourceItemService } from '../services/source_item_service.ts';
import { TranslationService } from '../services/translation_service.ts';
import { canEditSourceItem, canRestoreSourceItem } from '../source_item_lifecycle.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import KeyTranslationsTransformer from '../transformers/key_translations_transformer.ts';
import TranslationTransformer from '../transformers/translation_transformer.ts';
import { availableReviewDecisions } from '../translation_review.ts';
import {
	indexTranslationsValidator,
	updateSourceTextValidator,
	updateTranslationValidator,
} from '../validators/translations.ts';

@inject()
export default class TranslationsController {
	constructor(
		private projectQuery: ProjectQuery,
		private sourceItemService: SourceItemService,
		private translationService: TranslationService,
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
			canTrash: canEditSourceItem(state) && permissions.canTrash,
			canRestore: canRestoreSourceItem(state, permissions),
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
		const isSourceMode = params.language === project.defaultLanguage;
		const filters = await request.validateUsing(indexTranslationsValidator);
		const translation = isSourceMode
			? (item.translations.at(0) ?? null)
			: await this.sourceItemQuery.findTranslation(item.id, params.language);
		const canEdit = isSourceMode
			? await this.keyPolicy.canEditSource(user, project)
			: await this.keyPolicy.canEditTranslation(user, project, params.language);
		const isReadOnly = !canEditSourceItem(item.lifecycleState);
		const eligibleDecisions =
			!isReadOnly && translation && project.languages.some((language) => language.languageCode === params.language)
				? availableReviewDecisions(translation)
				: [];
		const decisions = await Promise.all(
			eligibleDecisions.map(async (decision) => {
				const canDecideTranslation = await this.keyPolicy.canDecideTranslation(
					user,
					project,
					params.language,
					decision,
				);

				return canDecideTranslation ? [decision] : [];
			}),
		);

		return inertia.modal(
			'projects/translations/edit',
			{
				project: ProjectTransformer.transform(project),
				keyItem: KeyTransformer.transform(item),
				translation: TranslationTransformer.transform(translation),
				languageCode: params.language,
				filters,
				readOnly: isReadOnly,
				sourceMode: isSourceMode,
				canEdit,
				reviewDecisions: decisions.flat(),
			},
			{
				route: 'projects.translations.index',
				params: { slug: project.slug },
				qs: filters,
			},
		);
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const isSourceMode = params.language === project.defaultLanguage;
		const canEdit = isSourceMode
			? await this.keyPolicy.canEditSource(user, project)
			: await this.keyPolicy.canEditTranslation(user, project, params.language);

		if (!canEdit) {
			session.flash(
				'error',
				isSourceMode
					? "You don't have permission to edit source text."
					: "You don't have permission to edit this language.",
			);

			return response.redirect().back();
		}

		try {
			if (isSourceMode) {
				const { text, minorChange } = await request.validateUsing(updateSourceTextValidator);

				if (text !== (item.translations.at(0)?.text ?? '')) {
					await this.sourceItemService.updateSourceText(project, item, text, user, {
						minorChange: minorChange ?? false,
					});
				}
			} else {
				const { text } = await request.validateUsing(updateTranslationValidator);

				await this.translationService.update(project, item, params.language, text ?? '', user);
			}
		} catch (error) {
			const fallback = isSourceMode ? 'Could not update source text' : 'Could not update translation';

			session.flash('error', error instanceof Error ? error.message : fallback);

			return response.redirect().back();
		}

		session.flash('success', isSourceMode ? 'Source text updated' : 'Translation updated');

		return response.redirect().toRoute('projects.translations.index', { slug: project.slug });
	}
}
