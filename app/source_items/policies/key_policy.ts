import { inject } from '@adonisjs/core';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import { canEditSourceItem } from '../lib/source_item_lifecycle.ts';
import { availableReviewDecisions } from '../lib/translation_review.ts';

type EditorPermissions = Awaited<ReturnType<KeyPolicy['editorPermissions']>>;

function permits(codes: string[] | null, language: string) {
	return codes === null || codes.includes(language);
}

export interface KeyPermissions {
	canRename: boolean;
	canEditMetadata: boolean;
	canArchive: boolean;
	canTrash: boolean;
}

export function editorActions({
	permissions,
	lifecycleState,
	language,
	isSource,
	translation,
}: {
	permissions: EditorPermissions;
	lifecycleState: string;
	language: string;
	isSource: boolean;
	translation?: { text: string; state: string };
}) {
	const canEdit = isSource ? permissions.canEditSource : permits(permissions.editableLanguageCodes, language);

	return {
		canEdit: canEditSourceItem(lifecycleState) && canEdit,
		reviewDecisions:
			translation && canEditSourceItem(lifecycleState)
				? availableReviewDecisions(translation).filter((decision) =>
						permits(
							decision === 'approve' ? permissions.approvableLanguageCodes : permissions.reviewableLanguageCodes,
							language,
						),
					)
				: [],
	};
}

@inject()
export class KeyPolicy {
	constructor(private permissionResolver: PermissionResolver) {}

	async editorPermissions(user: User, project: Project, client?: QueryClientContract) {
		const access = await this.permissionResolver.forScope(user, project, client);

		return {
			canArchive: access.can(PERMISSION.ArchiveSourceItem),
			canTrash: access.can(PERMISSION.DeleteSourceItem),
			canEditSource: access.can(PERMISSION.UpdateSourceItem),
			editableLanguageCodes: access.languagesFor(PERMISSION.UpdateTranslation),
			reviewableLanguageCodes: access.languagesFor(PERMISSION.ReviewTranslation),
			approvableLanguageCodes: access.languagesFor(PERMISSION.ApproveTranslation),
		};
	}

	async permissions(user: User, project: Project, client?: QueryClientContract): Promise<KeyPermissions> {
		const access = await this.permissionResolver.forScope(user, project, client);

		return {
			canRename: access.can(PERMISSION.RenameKey),
			canEditMetadata: access.can(PERMISSION.UpdateSourceItem),
			canArchive: access.can(PERMISSION.ArchiveSourceItem),
			canTrash: access.can(PERMISSION.DeleteSourceItem),
		};
	}

	async canCreate(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.CreateKey, project);
	}
}

export default KeyPolicy;
