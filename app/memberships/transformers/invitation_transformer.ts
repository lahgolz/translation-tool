import { BaseTransformer } from '@adonisjs/core/transformers';

import PermissionTransformer from '#permissions/transformers/permission_transformer';

import type Invitation from '../models/invitation.ts';
import invitationService from '../services/invitation_service.ts';

export default class InvitationTransformer extends BaseTransformer<Invitation> {
	toObject() {
		return {
			...this.pick(this.resource, ['id', 'email', 'projectId', 'expiresAt', 'createdAt']),
			isGlobal: this.resource.isGlobal,
			isExpired: this.resource.isExpired,
			url: invitationService.linkFor(this.resource),
			role: this.resource.role ? this.pick(this.resource.role, ['id', 'slug', 'title']) : null,
			permissions: PermissionTransformer.transform(this.resource.permissions),
			languages: this.resource.languages.map((language) => language.languageCode),
			invitedBy: this.resource.invitedBy ? this.pick(this.resource.invitedBy, ['id', 'name', 'email']) : null,
		};
	}
}
