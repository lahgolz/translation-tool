export const PERMISSION = {
	ViewProject: 'project.view',
	ManageProject: 'project.manage',
	ManageMembers: 'members.manage',
	CreateKey: 'key.create',
	RenameKey: 'key.rename',
	UpdateSourceItem: 'source_item.update',
	ArchiveSourceItem: 'source_item.archive',
	DeleteSourceItem: 'source_item.delete',
	UpdateTranslation: 'translation.update',
	ReviewTranslation: 'translation.review',
	ApproveTranslation: 'translation.approve',
	ExportTranslations: 'translation.export',
	ImportTranslations: 'translation.import',
	CreateComment: 'comment.create',
	ResolveComment: 'comment.resolve',
} as const;

export const PERMISSION_DEFINITIONS = [
	{ slug: PERMISSION.ViewProject, title: 'View projects', group: 'Projects' },
	{ slug: PERMISSION.ManageProject, title: 'Manage projects', group: 'Projects' },
	{ slug: PERMISSION.ManageMembers, title: 'Manage global membership', group: 'Members' },
	{ slug: PERMISSION.CreateKey, title: 'Create keys' },
	{ slug: PERMISSION.RenameKey, title: 'Rename keys' },
	{ slug: PERMISSION.UpdateSourceItem, title: 'Edit key metadata and source text' },
	{ slug: PERMISSION.ArchiveSourceItem, title: 'Archive and restore keys' },
	{ slug: PERMISSION.DeleteSourceItem, title: 'Trash and restore keys' },
	{ slug: PERMISSION.UpdateTranslation, title: 'Edit target-language translations' },
	{ slug: PERMISSION.ReviewTranslation, title: 'Review target-language translations' },
	{ slug: PERMISSION.ApproveTranslation, title: 'Approve target-language translations' },
	{ slug: PERMISSION.ExportTranslations, title: 'Export translations' },
	{ slug: PERMISSION.ImportTranslations, title: 'Import translations' },
	{ slug: PERMISSION.CreateComment, title: 'Create comments and replies', group: 'Comments' },
	{ slug: PERMISSION.ResolveComment, title: 'Resolve and reopen discussions', group: 'Comments' },
] as const;

export const DEFAULT_ROLES = [
	{
		slug: 'viewer',
		title: 'Viewer',
		description: 'View source items and translations.',
		permissions: [PERMISSION.ViewProject],
	},
	{
		slug: 'translator',
		isLanguageScoped: true,
		title: 'Translator',
		description: 'Edit assigned target-language translations.',
		permissions: [PERMISSION.ViewProject, PERMISSION.UpdateTranslation, PERMISSION.CreateComment],
	},
	{
		slug: 'reviewer',
		isLanguageScoped: true,
		title: 'Reviewer',
		description: 'Review translations and approve change requests.',
		permissions: [
			PERMISSION.ViewProject,
			PERMISSION.ReviewTranslation,
			PERMISSION.ApproveTranslation,
			PERMISSION.CreateComment,
			PERMISSION.ResolveComment,
		],
	},
	{
		slug: 'developer',
		title: 'Developer',
		description: 'Manage keys, import, export, archive, and draft promotion.',
		permissions: [
			PERMISSION.ExportTranslations,
			PERMISSION.ImportTranslations,
			PERMISSION.ViewProject,
			PERMISSION.CreateKey,
			PERMISSION.RenameKey,
			PERMISSION.UpdateSourceItem,
			PERMISSION.ArchiveSourceItem,
			PERMISSION.DeleteSourceItem,
			PERMISSION.CreateComment,
			PERMISSION.ResolveComment,
		],
	},
	{
		slug: 'manager',
		title: 'Manager',
		description: 'Manage projects, members, global assets, tasks, and workflows.',
		permissions: [
			PERMISSION.ExportTranslations,
			PERMISSION.ImportTranslations,
			PERMISSION.ViewProject,
			PERMISSION.ManageProject,
			PERMISSION.ManageMembers,
			PERMISSION.CreateKey,
			PERMISSION.RenameKey,
			PERMISSION.UpdateSourceItem,
			PERMISSION.ArchiveSourceItem,
			PERMISSION.DeleteSourceItem,
			PERMISSION.CreateComment,
			PERMISSION.ResolveComment,
		],
	},
] as const;

export const ADMIN_ROLE = {
	slug: 'admin',
	title: 'Admin',
	description: 'Full administrative access. Bypasses all permission checks.',
} as const;

export const SYSTEM_ROLE_SLUGS: string[] = [ADMIN_ROLE.slug, ...DEFAULT_ROLES.map(({ slug }) => slug)];

export const LANGUAGE_PERMISSIONS: ReadonlySet<string> = new Set([
	PERMISSION.UpdateTranslation,
	PERMISSION.ReviewTranslation,
	PERMISSION.ApproveTranslation,
	PERMISSION.CreateComment,
	PERMISSION.ResolveComment,
]);

export function isLanguageScopedRole(slug: string) {
	return DEFAULT_ROLES.some((role) => role.slug === slug && 'isLanguageScoped' in role);
}

export function permissionGroup(slug: string) {
	const definition = PERMISSION_DEFINITIONS.find((permission) => permission.slug === slug);

	return (definition && 'group' in definition ? definition.group : undefined) ?? slug.split('.', 1)[0];
}

export function isProtectedRole(role: { isSystem: boolean; slug: string }) {
	return role.isSystem || role.slug === ADMIN_ROLE.slug;
}
