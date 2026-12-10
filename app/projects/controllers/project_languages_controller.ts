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
		const project = await this.projectQuery.findById(params.projectId, false);
		const { language } = await request.validateUsing(addProjectLanguageValidator);

		const result = await this.projectService.addLanguage(project, language);

		if (result === 'added') {
			session.flash('success', 'Language added');
		} else {
			const messages = {
				duplicate: 'That language has already been added',
				memberships: 'Remove existing membership assignments for this language before adding it again',
				invitations: 'Revoke pending invitations for this language before adding it again',
			};

			session.flash('error', messages[result]);
		}

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId, false);

		const result = await this.projectService.removeLanguage(project, params.language);

		if (result === 'removed') {
			session.flash('success', 'Language removed');
		} else {
			const messages = {
				default: 'The default language cannot be removed',
				missing: 'That language is not part of this project',
				translations: 'This language cannot be removed because it has saved translations',
				memberships: 'Remove membership assignments for this language before removing it',
				invitations: 'Revoke pending invitations for this language before removing it',
			};

			session.flash('error', messages[result]);
		}

		return response.redirect().back();
	}

	async setDefault({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId, false);

		const updated = await this.projectService.setDefaultLanguage(project, params.language);

		if (updated) {
			session.flash('success', 'Default language updated');
		} else {
			session.flash('error', 'That language is not part of this project');
		}

		return response.redirect().back();
	}
}
