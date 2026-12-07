import { Acl } from '@holoyan/adonisjs-permissions';

export async function createRole(slug: string, title: string) {
	return Acl.role().create({ slug, title });
}

export async function createViewerRole() {
	const permission = await Acl.permission().create({ slug: 'project.view', title: 'View projects' });
	const role = await createRole('viewer', 'Viewer');

	await Acl.role(role).sync([permission.slug]);

	return role;
}
