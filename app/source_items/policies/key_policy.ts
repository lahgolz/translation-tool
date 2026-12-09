import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import type { ReviewDecision } from '../translation_review.ts';

export interface KeyPermissions {
	canRename: boolean;
	canEditMetadata: boolean;
	canArchive: boolean;
	canTrash: boolean;
}

@inject()
export class KeyPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async indexPermissions(user: User, project: Project) {
		const [
			canArchive,
			canTrash,
			canEditSource,
			editableLanguageCodes,
			reviewableLanguageCodes,
			approvableLanguageCodes,
		] = await Promise.all([
			this.permissionResolver.can(user, 'source_item.archive', project),
			this.permissionResolver.can(user, 'source_item.delete', project),
			this.canEditSource(user, project),
			this.permissionResolver.languagesFor(user, 'translation.update', project),
			this.permissionResolver.languagesFor(user, 'translation.review', project),
			this.permissionResolver.languagesFor(user, 'translation.approve', project),
		]);

		return {
			canArchive,
			canTrash,
			canEditSource,
			editableLanguageCodes,
			reviewableLanguageCodes,
			approvableLanguageCodes,
		};
	}

	async permissions(user: User, project: Project): Promise<KeyPermissions> {
		const [canRename, canEditMetadata, canArchive, canTrash] = await Promise.all([
			this.permissionResolver.can(user, 'key.rename', project),
			this.permissionResolver.can(user, 'source_item.update', project),
			this.permissionResolver.can(user, 'source_item.archive', project),
			this.permissionResolver.can(user, 'source_item.delete', project),
		]);

		return {
			canRename,
			canEditMetadata,
			canArchive,
			canTrash,
		};
	}

	async canCreate(user: User, project: Project) {
		return this.permissionResolver.can(user, 'key.create', project);
	}

	async canEditSource(user: User, project: Project) {
		return this.permissionResolver.can(user, 'source_item.update', project);
	}

	async canEditTranslation(user: User, project: Project, languageCode: string) {
		return this.permissionResolver.canForLanguage(user, 'translation.update', project, languageCode);
	}

	async canDecideTranslation(user: User, project: Project, languageCode: string, decision: ReviewDecision) {
		const permission = decision === 'approve' ? 'translation.approve' : 'translation.review';

		return this.permissionResolver.canForLanguage(user, permission, project, languageCode);
	}
}

export default KeyPolicy;
