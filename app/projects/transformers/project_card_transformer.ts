import { BaseTransformer } from '@adonisjs/core/transformers';

import type Project from '../models/project.ts';
import type { ProjectDestination } from '../policies/project_policy.ts';
import ProjectTransformer from './project_transformer.ts';

export default class ProjectCardTransformer extends BaseTransformer<{
	project: Project;
	destination: ProjectDestination;
	showSettingsAction: boolean;
}> {
	async toObject() {
		const { project, destination, showSettingsAction } = this.resource;

		return {
			...(await new ProjectTransformer(project).toObject()),
			destination,
			showSettingsAction,
		};
	}
}
