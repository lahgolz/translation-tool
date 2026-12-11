import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/catalogue';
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
			this.permissionResolver.can(user, PERMISSION.ArchiveSourceItem, project),
			this.permissionResolver.can(user, PERMISSION.DeleteSourceItem, project),
			this.canEditSource(user, project),
			this.permissionResolver.languagesFor(user, PERMISSION.UpdateTranslation, project),
			this.permissionResolver.languagesFor(user, PERMISSION.ReviewTranslation, project),
			this.permissionResolver.languagesFor(user, PERMISSION.ApproveTranslation, project),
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
			this.permissionResolver.can(user, PERMISSION.RenameKey, project),
			this.permissionResolver.can(user, PERMISSION.UpdateSourceItem, project),
			this.permissionResolver.can(user, PERMISSION.ArchiveSourceItem, project),
			this.permissionResolver.can(user, PERMISSION.DeleteSourceItem, project),
		]);

		return {
			canRename,
			canEditMetadata,
			canArchive,
			canTrash,
		};
	}

	async canCreate(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.CreateKey, project);
	}

	async canEditSource(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.UpdateSourceItem, project);
	}

	async canEditTranslation(user: User, project: Project, languageCode: string) {
		return this.permissionResolver.canForLanguage(user, PERMISSION.UpdateTranslation, project, languageCode);
	}

	async canDecideTranslation(user: User, project: Project, languageCode: string, decision: ReviewDecision) {
		const permission = decision === 'approve' ? PERMISSION.ApproveTranslation : PERMISSION.ReviewTranslation;

		return this.permissionResolver.canForLanguage(user, permission, project, languageCode);
	}
}

export default KeyPolicy;
