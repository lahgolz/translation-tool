import KeyMetadata from '#source_items/models/key_metadata';
import Translation from '#source_items/models/translation';
import SourceItemService from '#source_items/services/source_item_service';
import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Project from '#projects/models/project';
import { grantMembership } from '#test-helpers/grants';
import User from '#users/models/user';

const sourceItemService = await app.container.make(SourceItemService);

async function createAuthorizedUser(email: string, project: Project, permissions: string[]) {
	const user = await User.create({ email, password: 'secret123' });
	await grantMembership(user, permissions, project);

	return user;
}

test.group('Keys', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('opens the create key modal for a user with key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer@example.com', project, ['project.view', 'key.create']);

		const response = await client.get(`/projects/${project.slug}/keys/create`).loginAs(user);

		response.assertStatus(200);
	});

	test('rejects the create key modal for a user without key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer2@example.com', project, ['project.view']);

		const response = await client.get(`/projects/${project.slug}/keys/create`).loginAs(user).redirects(0);

		response.assertHeader('location', `/projects/${project.slug}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('creates a key', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer2@example.com', project, ['project.view', 'key.create']);

		const response = await client
			.post(`/projects/${project.slug}/keys`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', sourceText: 'Sign in', characterLimit: '40' });

		const keyMetadata = await KeyMetadata.query()
			.where('projectId', project.id)
			.andWhere('keyName', 'auth.title')
			.firstOrFail();
		assert.equal(keyMetadata.characterLimit, 40);

		response.assertHeader('location', `/projects/${project.slug}/keys/${keyMetadata.sourceItemId}`);
	});

	test('rejects key creation for a user without the key.create permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer3@example.com', project, ['project.view']);

		const response = await client
			.post(`/projects/${project.slug}/keys`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', sourceText: 'Sign in' });

		response.assertHeader('location', `/projects/${project.slug}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('rejects a duplicate key name as an inline field error', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer3@example.com', project, ['project.view', 'key.create']);
		const actor = await UserFactory.create();
		await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);

		const response = await client
			.post(`/projects/${project.slug}/keys`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/keys/create`)
			.form({ keyName: 'auth.title', sourceText: 'Sign in again' });

		response.assertInertiaPropsContains({
			errors: { keyName: 'A key with this name already exists in this namespace.' },
		});
	});

	test('shows a key for an authorized user', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer4@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client.get(`/projects/${project.slug}/keys/${sourceItem.id}`).loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('projects/keys/show');
		response.assertInertiaPropsContains({
			keyItem: { keyName: 'auth.title', sourceText: 'Sign in' },
		});
	});

	test('opens the edit key modal for an authorized user', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer8@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.get(`/projects/${project.slug}/keys/${sourceItem.id}/edit`)
			.loginAs(user)
			.withInertia();

		response.assertStatus(200);
		response.assertInertiaPropsContains({
			modal: { component: 'projects/keys/edit', props: { keyItem: { keyName: 'auth.title' } } },
		});
	});

	test('rejects the edit key modal for a user without the project.view permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await User.create({ email: 'no-access-edit@example.com', password: 'secret123' });
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.get(`/projects/${project.slug}/keys/${sourceItem.id}/edit`)
			.loginAs(user)
			.redirects(0);

		response.assertHeader('location', `/projects/${project.slug}`);
	});

	test('renames a key and updates its metadata', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer4@example.com', project, [
			'project.view',
			'key.rename',
			'source_item.update',
		]);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({
				keyName: 'auth.heading',
				description: 'Login title',
				characterLimit: '60',
			});

		response.assertHeader('location', `/projects/${project.slug}/keys/${sourceItem.id}`);

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();
		assert.equal(keyMetadata.keyName, 'auth.heading');
		assert.equal(keyMetadata.description, 'Login title');
		assert.equal(keyMetadata.characterLimit, 60);
	});

	test('updates the source text and creates a new translation version', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer5@example.com', project, ['project.view', 'source_item.update']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', sourceText: 'Log in' });

		response.assertHeader('location', `/projects/${project.slug}/keys/${sourceItem.id}`);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();
		assert.equal(sourceTranslation.text, 'Log in');
		assert.equal(sourceTranslation.versionNumber, 2);
	});

	test('clears key metadata fields and rejects updates to archived keys', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer-clear@example.com', project, [
			'project.view',
			'source_item.update',
			'source_item.archive',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', namespace: 'auth', sourceText: 'Sign in', description: 'Login title' },
			user,
		);

		const clearResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', namespace: '', description: '' });
		clearResponse.assertHeader('location', `/projects/${project.slug}/keys/${sourceItem.id}`);

		const metadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();
		assert.equal(metadata.namespace, '');
		assert.isNull(metadata.description);

		await sourceItemService.archiveKey(sourceItem, 'No longer used', user);

		const archivedResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/keys/${sourceItem.id}`)
			.form({ keyName: 'auth.title', sourceText: 'Changed' });
		archivedResponse.assertFlashMessage('error', 'Only active keys can be updated.');

		await sourceItem.refresh();
		assert.equal(sourceItem.lifecycleState, 'archived');
	});

	test('rejects renaming into a name that already exists as an inline field error', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer6@example.com', project, ['project.view', 'key.rename']);
		const actor = await UserFactory.create();
		await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);
		const second = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.subtitle', sourceText: 'Welcome back' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.slug}/keys/${second.id}`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/keys/${second.id}`)
			.form({ keyName: 'auth.title', sourceText: 'Welcome back' });

		response.assertInertiaPropsContains({
			errors: { keyName: 'A key with this name already exists in this namespace.' },
		});
	});

	test('rejects key updates for a user without key.rename or source_item.update', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer5@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.heading', sourceText: 'Sign in' });

		response.assertHeader('location', `/projects/${project.slug}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('archives a key with a reason', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer7@example.com', project, ['project.view', 'source_item.archive']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/archive`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ reason: 'No longer used' });

		response.assertStatus(302);

		await sourceItem.refresh();
		assert.equal(sourceItem.lifecycleState, 'archived');
	});

	test('requires a reason to archive a key', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer8@example.com', project, ['project.view', 'source_item.archive']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/archive`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/keys/${sourceItem.id}`)
			.form({ reason: '' });

		response.assertInertiaPropsContains({
			errors: { reason: 'The reason field must be defined' },
		});
	});

	test('rejects archiving a key for a user without the source_item.archive permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer6@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/archive`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ reason: 'No longer used' });

		response.assertHeader('location', `/projects/${project.slug}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('trashes and restores a key', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('developer9@example.com', project, [
			'project.view',
			'source_item.delete',
			'source_item.archive',
		]);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const trashResponse = await client
			.delete(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		trashResponse.assertStatus(302);
		await sourceItem.refresh();
		assert.equal(sourceItem.lifecycleState, 'trashed');

		const restoreResponse = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/restore`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		restoreResponse.assertStatus(302);
		await sourceItem.refresh();
		assert.equal(sourceItem.lifecycleState, 'active');
	});

	test('rejects trashing a key for a user without the source_item.delete permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createAuthorizedUser('viewer7@example.com', project, ['project.view']);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.delete(`/projects/${project.slug}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		response.assertHeader('location', `/projects/${project.slug}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});
});
