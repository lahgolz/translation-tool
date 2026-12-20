import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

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

		await this.projectService.updatePicture(project, picture);

		session.flash('success', 'Project picture updated');

		return response.redirect().back();
	}

	async destroy(context: HttpContext) {
		const { response, session } = context;
		const project = await projectForRequest(context, false);

		await this.projectService.removePicture(project);

		session.flash('success', 'Project picture removed');

		return response.redirect().back();
	}
}
