import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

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
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const { picture } = await request.validateUsing(uploadProjectPictureValidator);

		await this.projectService.updatePicture(project, picture);

		session.flash('success', 'Project picture updated');

		return response.redirect().back();
	}

	async destroy({ params, response, session }: HttpContext) {
		const project = await this.projectQuery.findBySlug(params.slug, false);

		await this.projectService.removePicture(project);

		session.flash('success', 'Project picture removed');

		return response.redirect().back();
	}
}
