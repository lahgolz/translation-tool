import type { Data } from '#generated/data';

export interface PermissionGroup {
	name: string;
	items: Data.Permissions.Permission[];
}

export function groupPermissions(permissions: Data.Permissions.Permission[]): PermissionGroup[] {
	const groups = new Map<string, Data.Permissions.Permission[]>();

	for (const permission of permissions) {
		const category = permission.group;
		const group = groups.get(category);

		if (group) {
			group.push(permission);
		} else {
			groups.set(category, [permission]);
		}
	}

	return [...groups].map(([name, items]) => ({ name, items }));
}
