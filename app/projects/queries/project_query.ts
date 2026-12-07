import Project from '../models/project.ts';

export class ProjectQuery {
	async findBySlug(slug: string, shouldLoadLanguages = true) {
		const query = Project.query().where('slug', slug);

		if (shouldLoadLanguages) {
			query.preload('languages');
		}

		return query.firstOrFail();
	}

	async findOptionalBySlug(slug?: string) {
		if (!slug) {
			return null;
		}

		return Project.query().where('slug', slug).first();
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
