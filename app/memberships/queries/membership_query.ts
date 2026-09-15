import type Project from '#projects/models/project';

import Membership from '../models/membership.ts';

export class MembershipQuery {
	async findInScope(id: string, project: Project | null) {
		const query = Membership.query().where('id', id);

		return (project ? query.where('projectId', project.id) : query.whereNull('projectId')).firstOrFail();
	}
}

export default MembershipQuery;
