import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { ProjectQuery } from '../queries/project_query.ts';
import { ProjectService } from '../services/project_service.ts';
import { addProjectLanguageValidator } from '../validators/project_language.ts';

@inject()
export default class ProjectLanguagesController {
	constructor(
		private projectQuery: ProjectQuery,
		private projectService: ProjectService,
	) {}

	async store({ params, request, response, session }: HttpContext) {
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const { language } = await request.validateUsing(addProjectLanguageValidator);

		const added = await this.projectService.addLanguage(project, language);

		if (added) {
			session.flash('success', 'Language added');
		} else {
			session.flash('error', 'That language has already been added');
		}

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findBySlug(params.slug, false);

		const removed = await this.projectService.removeLanguage(project, params.language);

		if (removed) {
			session.flash('success', 'Language removed');
		} else {
			session.flash('error', 'The default language cannot be removed');
		}

		return response.redirect().back();
	}

	async setDefault({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findBySlug(params.slug, false);

		const updated = await this.projectService.setDefaultLanguage(project, params.language);

		if (updated) {
			session.flash('success', 'Default language updated');
		} else {
			session.flash('error', 'That language is not part of this project');
		}

		return response.redirect().back();
	}
}
