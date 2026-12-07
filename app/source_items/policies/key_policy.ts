import { inject } from '@adonisjs/core';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

export interface KeyPermissions {
	canRename: boolean;
	canEditMetadata: boolean;
	canArchive: boolean;
	canTrash: boolean;
	canRestore: boolean;
}

@inject()
export class KeyPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async indexPermissions(user: User, project: Project) {
		const [canCreate, canArchive, canTrash, canEditSource] = await Promise.all([
			this.canCreate(user, project),
			this.permissionResolver.can(user, 'source_item.archive', project),
			this.permissionResolver.can(user, 'source_item.delete', project),
			this.canEditSource(user, project),
		]);

		return {
			canCreate,
			canArchive,
			canTrash,
			canEditSource,
			editableLanguageCodes: await this.permissionResolver.languagesFor(user, 'translation.update', project),
			reviewableLanguageCodes: await this.permissionResolver.languagesFor(user, 'translation.review', project),
			approvableLanguageCodes: await this.permissionResolver.languagesFor(user, 'translation.approve', project),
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
			canRestore: canArchive || canTrash,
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

	async canReviewTranslation(user: User, project: Project, languageCode: string) {
		return this.permissionResolver.canForLanguage(user, 'translation.review', project, languageCode);
	}

	async canApproveTranslation(user: User, project: Project, languageCode: string) {
		return this.permissionResolver.canForLanguage(user, 'translation.approve', project, languageCode);
	}
}

export default KeyPolicy;
