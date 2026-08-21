import sourceItemService from '#source_items/services/source_item_service';
import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Project from '#projects/models/project';
import { grantMembership } from '#test-helpers/grants';
import User from '#users/models/user';

async function createAuthorizedUser(email: string, project: Project, permissions: string[]) {
	const user = await User.create({ email, password: 'secret123' });
	await grantMembership(user, permissions, project);

	return user;
}

test.group('Translations', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('requires authentication to list translations', async ({ client }) => {
		const project = await ProjectFactory.create();

		const response = await client.get(`/projects/${project.slug}/translations`).redirects(0);

		response.assertHeader('location', '/login');
	});

	test('rejects a user without the project.view permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await User.create({ email: 'no-access-tr@example.com', password: 'secret123' });

		const response = await client.get(`/projects/${project.slug}/translations`).loginAs(user).redirects(0);

		response.assertHeader('location', `/projects/${project.slug}`);
	});

	test('lists active keys with translations for the requested language', async ({ client }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createAuthorizedUser('translator1@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);

		const response = await client
			.get(`/projects/${project.slug}/translations`)
			.qs({ languages: 'en' })
			.loginAs(user)
			.withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('projects/translations/index');
		response.assertInertiaPropsContains({
			languages: ['en'],
			keys: [{ keyName: 'auth.title', translations: [{ languageCode: 'en', text: 'Sign in' }] }],
		});
	});

	test('excludes archived keys from the table', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }]);
		const user = await createAuthorizedUser('translator2@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await sourceItemService.archiveKey(sourceItem, 'No longer used', actor);

		const response = await client
			.get(`/projects/${project.slug}/translations`)
			.qs({ languages: 'en' })
			.loginAs(user)
			.withInertia();

		const props = response.body().props as { keys: unknown[] };
		assert.lengthOf(props.keys, 0);
	});

	test('filters keys by state', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }]);
		const user = await createAuthorizedUser('translator5@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await sourceItemService.archiveKey(sourceItem, 'No longer used', actor);

		const response = await client
			.get(`/projects/${project.slug}/translations`)
			.qs({ languages: 'en', state: 'archived' })
			.loginAs(user)
			.withInertia();

		response.assertInertiaPropsContains({ state: 'archived' });
		const props = response.body().props as { keys: unknown[] };
		assert.lengthOf(props.keys, 1);
	});

	test('defaults to active keys when no state is requested', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('translator6@example.com', project, ['project.view']);

		const response = await client.get(`/projects/${project.slug}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ state: 'active' });
	});

	test('exposes canCreate for a user with key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('translator7@example.com', project, ['project.view', 'key.create']);

		const response = await client.get(`/projects/${project.slug}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ canCreate: true });
	});

	test('hides canCreate for a user without key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('translator8@example.com', project, ['project.view']);

		const response = await client.get(`/projects/${project.slug}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ canCreate: false, canTrash: false, canRestore: false });
	});

	test('falls back to all project languages when none are requested', async ({ client }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createAuthorizedUser('translator3@example.com', project, ['project.view']);

		const response = await client.get(`/projects/${project.slug}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ languages: ['en', 'fr'] });
	});

	test('ignores language codes that are not part of the project', async ({ client }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createAuthorizedUser('translator4@example.com', project, ['project.view']);

		const response = await client
			.get(`/projects/${project.slug}/translations`)
			.qs({ languages: 'en,de' })
			.loginAs(user)
			.withInertia();

		response.assertInertiaPropsContains({ languages: ['en'] });
	});
});
