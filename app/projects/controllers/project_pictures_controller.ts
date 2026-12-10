import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import logger from '@adonisjs/core/services/logger';
import { ValidationError } from '@vinejs/vine';

import { ProjectQuery } from '../queries/project_query.ts';
import { ProjectService } from '../services/project_service.ts';
import { uploadProjectPictureValidator } from '../validators/project_picture.ts';

@inject()
export default class ProjectPicturesController {
	constructor(
		private projectQuery: ProjectQuery,
		private projectService: ProjectService,
	) {}

	async store({ params, request, response, session }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId, false);
		const { picture } = await request.validateUsing(uploadProjectPictureValidator);

		try {
			await this.projectService.updatePicture(project, picture);
		} catch (error) {
			logger.error({ err: error, projectId: project.id }, 'Could not update project picture');

			throw new ValidationError([
				{ field: 'picture', message: 'Could not upload the picture. Please try again.', rule: 'upload' },
			]);
		}

		session.flash('success', 'Project picture updated');

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId, false);

		try {
			await this.projectService.removePicture(project);
		} catch (error) {
			logger.error({ err: error, projectId: project.id }, 'Could not remove project picture');

			throw new ValidationError([
				{ field: 'picture', message: 'Could not remove the picture. Please try again.', rule: 'remove' },
			]);
		}

		session.flash('success', 'Project picture removed');

		return response.redirect().back();
	}
}
