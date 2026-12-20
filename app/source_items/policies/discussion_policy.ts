import type { PermissionAccess } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';

export function discussionActions(access: PermissionAccess, lifecycleState: string, languageCode: string | null) {
	const canWrite =
		access.can(PERMISSION.ViewProject) &&
		(lifecycleState === 'active' || (lifecycleState === 'archived' && access.can(PERMISSION.ArchiveSourceItem)));

	const permits = (permission: string) => {
		const languages = access.languagesFor(permission);

		return (
			canWrite &&
			access.can(permission) &&
			(languageCode === null || languages === null || languages.includes(languageCode))
		);
	};

	return {
		canComment: permits(PERMISSION.CreateComment),
		canResolve: permits(PERMISSION.ResolveComment),
	};
}
