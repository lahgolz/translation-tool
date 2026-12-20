import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { projectForRequest } from '#permissions/middleware/project_scope';

import { ProjectService } from '../services/project_service.ts';
import { addProjectLanguageValidator } from '../validators/project_language.ts';

@inject()
export default class ProjectLanguagesController {
	constructor(private projectService: ProjectService) {}

	async store(context: HttpContext) {
		const { request, response, session } = context;
		const project = await projectForRequest(context, false);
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

	async destroy(context: HttpContext) {
		const { params, response, session } = context;
		const project = await projectForRequest(context, false);

		const result = await this.projectService.removeLanguage(project, params.language);

		if (result === 'removed') {
			session.flash('success', 'Language removed');
		} else {
			const messages = {
				default: 'The default language cannot be removed',
				missing: 'That language is not part of this project',
				translations: 'This language cannot be removed because it has saved translations',
				discussions: 'This language cannot be removed because it has discussions',
				memberships: 'Remove membership assignments for this language before removing it',
				invitations: 'Revoke pending invitations for this language before removing it',
			};

			session.flash('error', messages[result]);
		}

		return response.redirect().back();
	}

	async setDefault(context: HttpContext) {
		const { params, response, session } = context;
		const project = await projectForRequest(context, false);

		const updated = await this.projectService.setDefaultLanguage(project, params.language);

		if (updated) {
			session.flash('success', 'Default language updated');
		} else {
			session.flash('error', 'That language is not part of this project');
		}

		return response.redirect().back();
	}
}
