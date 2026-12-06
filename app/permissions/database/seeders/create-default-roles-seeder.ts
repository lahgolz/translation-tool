import { BaseSeeder } from '@adonisjs/lucid/seeders';
import { Acl } from '@holoyan/adonisjs-permissions';

import Role from '#permissions/models/role';

const PERMISSIONS = [
	{ slug: 'project.view', title: 'View projects' },
	{ slug: 'project.manage', title: 'Manage projects' },
	{ slug: 'members.manage', title: 'Manage global membership' },
	{ slug: 'key.create', title: 'Create keys' },
	{ slug: 'key.rename', title: 'Rename keys' },
	{ slug: 'source_item.update', title: 'Edit key metadata and source text' },
	{ slug: 'source_item.archive', title: 'Archive and restore keys' },
	{ slug: 'source_item.delete', title: 'Trash and restore keys' },
	{ slug: 'translation.update', title: 'Edit target-language translations' },
	{ slug: 'translation.review', title: 'Review target-language translations' },
	{ slug: 'translation.approve', title: 'Approve target-language translations' },
	{ slug: 'translation.export', title: 'Export translations' },
	{ slug: 'translation.import', title: 'Import translations' },
] as const;

const DEFAULT_ROLES = [
	{
		slug: 'viewer',
		title: 'Viewer',
		description: 'View source items and translations.',
		permissions: ['project.view'],
	},
	{
		slug: 'translator',
		title: 'Translator',
		description: 'Edit assigned target-language translations.',
		permissions: ['project.view', 'translation.update'],
	},
	{
		slug: 'reviewer',
		title: 'Reviewer',
		description: 'Review translations and approve change requests.',
		permissions: ['project.view', 'translation.review', 'translation.approve'],
	},
	{
		slug: 'developer',
		title: 'Developer',
		description: 'Manage keys, import, export, archive, and draft promotion.',
		permissions: [
			'translation.export',
			'translation.import',
			'project.view',
			'key.create',
			'key.rename',
			'source_item.update',
			'source_item.archive',
			'source_item.delete',
		],
	},
	{
		slug: 'manager',
		title: 'Manager',
		description: 'Manage projects, members, global assets, tasks, and workflows.',
		permissions: [
			'translation.export',
			'translation.import',
			'project.view',
			'project.manage',
			'members.manage',
			'key.create',
			'key.rename',
			'source_item.update',
			'source_item.archive',
			'source_item.delete',
		],
	},
] as const;

export default class CreateDefaultRolesSeeder extends BaseSeeder {
	async run() {
		for (const permission of PERMISSIONS) {
			await Acl.permission().create(permission);
		}

		for (const role of DEFAULT_ROLES) {
			const created = await Acl.role().create({ slug: role.slug, title: role.title });

			await Role.query().where('id', created.id).update({ description: role.description, isSystem: true });
			await Acl.role(created).sync([...role.permissions]);
		}

		await Role.query().where('slug', 'admin').update({
			title: 'Admin',
			description: 'Full administrative access. Bypasses all permission checks.',
			isSystem: true,
		});
	}
}
