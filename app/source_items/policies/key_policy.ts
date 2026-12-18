import { inject } from '@adonisjs/core';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import {
	languagesForPermission,
	PermissionResolver,
	permissionSlugsOf,
} from '#memberships/services/permission_resolver';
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
		const grants = await this.permissionResolver.grantsFor(user, project, client);
		const slugs = grants === 'all' ? grants : permissionSlugsOf(grants);
		const can = (permission: string) => slugs === 'all' || slugs.has(permission);
		const languages = (permission: string) => (grants === 'all' ? null : languagesForPermission(grants, permission));

		return {
			canArchive: can(PERMISSION.ArchiveSourceItem),
			canTrash: can(PERMISSION.DeleteSourceItem),
			canEditSource: can(PERMISSION.UpdateSourceItem),
			editableLanguageCodes: languages(PERMISSION.UpdateTranslation),
			reviewableLanguageCodes: languages(PERMISSION.ReviewTranslation),
			approvableLanguageCodes: languages(PERMISSION.ApproveTranslation),
		};
	}

	async permissions(user: User, project: Project, client?: QueryClientContract): Promise<KeyPermissions> {
		const slugs = await this.permissionResolver.permissionSlugs(user, project, client);
		const can = (permission: string) => slugs === 'all' || slugs.has(permission);

		return {
			canRename: can(PERMISSION.RenameKey),
			canEditMetadata: can(PERMISSION.UpdateSourceItem),
			canArchive: can(PERMISSION.ArchiveSourceItem),
			canTrash: can(PERMISSION.DeleteSourceItem),
		};
	}

	async canCreate(user: User, project: Project) {
		return this.permissionResolver.can(user, PERMISSION.CreateKey, project);
	}
}

export default KeyPolicy;
