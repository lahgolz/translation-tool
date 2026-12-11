import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import logger from '@adonisjs/core/services/logger';
import { ValidationError } from '@vinejs/vine';

import { projectForRequest } from '#permissions/middleware/project_scope';

import { ProjectService } from '../services/project_service.ts';
import { uploadProjectPictureValidator } from '../validators/project_picture.ts';

@inject()
export default class ProjectPicturesController {
	constructor(private projectService: ProjectService) {}

	async store(context: HttpContext) {
		const { request, response, session } = context;
		const project = await projectForRequest(context, false);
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

	async destroy(context: HttpContext) {
		const { response, session } = context;
		const project = await projectForRequest(context, false);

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
