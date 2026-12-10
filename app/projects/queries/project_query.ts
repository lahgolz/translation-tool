import Project from '../models/project.ts';

const MAX_PROJECT_ID = 2_147_483_647;

export class ProjectQuery {
	async findById(id: number, shouldLoadLanguages = true) {
		const query = Project.query().where('id', id);

		if (shouldLoadLanguages) {
			query.preload('languages');
		}

		return query.firstOrFail();
	}

	async findOptionalById(id?: number) {
		if (!id || id > MAX_PROJECT_ID) {
			return null;
		}

		return Project.query().where('id', id).first();
	}

	async listForIds(ids: number[] | 'all') {
		const query = Project.query().preload('languages').orderBy('name', 'asc');

		if (ids !== 'all') {
			query.whereIn('id', ids);
		}

		return query;
	}
}

export default ProjectQuery;
