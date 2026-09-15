import type Project from '#projects/models/project';

import Invitation from '../models/invitation.ts';

export class InvitationQuery {
	async findInScope(id: string, project: Project | null) {
		const query = Invitation.query().where('id', id);

		return (project ? query.where('projectId', project.id) : query.whereNull('projectId')).firstOrFail();
	}
}

export default InvitationQuery;
