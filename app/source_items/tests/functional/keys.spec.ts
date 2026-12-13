import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { editorVersion } from '#test-helpers/editor';
import { createUserWithGrants } from '#test-helpers/grants';

import KeyMetadata from '../../models/key_metadata.ts';
import Translation from '../../models/translation.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const sourceItemService = await app.container.make(SourceItemService);

test.group('Keys', () => {
	test('opens the create key modal for a user with key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.create'], project);

		const response = await client.get(`/projects/${project.id}/keys/create`).loginAs(user);

		response.assertStatus(200);
	});

	test('rejects the create key modal for a user without key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);

		const response = await client.get(`/projects/${project.id}/keys/create`).loginAs(user).redirects(0);

		response.assertHeader('location', `/projects/${project.id}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('creates a key', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.create'], project);

		const response = await client
			.post(`/projects/${project.id}/keys`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', sourceText: 'Sign in', characterLimit: '40' });

		const keyMetadata = await KeyMetadata.query()
			.where('projectId', project.id)
			.andWhere('keyName', 'auth.title')
			.firstOrFail();

		assert.equal(keyMetadata.characterLimit, 40);

		response.assertHeader('location', `/projects/${project.id}/translations`);
	});

	test('rejects key creation for a user without the key.create permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);

		const response = await client
			.post(`/projects/${project.id}/keys`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', sourceText: 'Sign in' });

		response.assertHeader('location', `/projects/${project.id}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('rejects a duplicate key name as an inline field error', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.create'], project);
		const actor = await UserFactory.create();

		await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);

		const response = await client
			.post(`/projects/${project.id}/keys`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/keys/create`)
			.form({ keyName: 'auth.title', sourceText: 'Sign in again' });

		response.assertInertiaPropsContains({
			errors: { keyName: 'A key with this name already exists in this namespace.' },
		});
	});

	test('opens the edit key modal for an authorized user', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client.get(`/projects/${project.id}/keys/${sourceItem.id}/edit`).loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaPropsContains({
			modal: { component: 'projects/keys/edit', props: { keyItem: { keyName: 'auth.title' } } },
		});
	});

	test('rejects the edit key modal for a user without the project.view permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await UserFactory.create();
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client.get(`/projects/${project.id}/keys/${sourceItem.id}/edit`).loginAs(user).redirects(0);

		response.assertHeader('location', `/projects/${project.id}`);
	});

	test('renames a key and updates its metadata', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.rename', 'source_item.update'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({
				keyName: 'auth.heading',
				description: 'Login title',
				characterLimit: '60',
			});

		response.assertHeader('location', `/projects/${project.id}/translations`);

		const keyMetadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.equal(keyMetadata.keyName, 'auth.heading');
		assert.equal(keyMetadata.description, 'Login title');
		assert.equal(keyMetadata.characterLimit, 60);
	});

	test('changes the key name and namespace using only the final pair', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.rename', 'source_item.update'], project);
		const actor = await UserFactory.create();

		await sourceItemService.createKey(project, { keyName: 'heading', namespace: 'old', sourceText: 'Other' }, actor);

		const item = await sourceItemService.createKey(
			project,
			{ keyName: 'title', namespace: 'old', sourceText: 'Sign in' },
			actor,
		);
		const translation = await Translation.findByOrFail('sourceItemId', item.id);

		const response = await client
			.put(`/projects/${project.id}/keys/${item.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'heading', namespace: 'new' });

		response.assertHeader('location', `/projects/${project.id}/translations`);

		const metadata = await KeyMetadata.findByOrFail('sourceItemId', item.id);

		assert.equal(metadata.namespace, 'new');
		assert.equal(metadata.keyName, 'heading');

		await translation.refresh();

		assert.equal(translation.sourceItemId, item.id);
		assert.equal(translation.versionNumber, 1);
	});

	test('checks conflicts against the existing namespace for a rename-only grant', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.rename'], project);
		const actor = await UserFactory.create();

		await sourceItemService.createKey(project, { keyName: 'heading', sourceText: 'In the root' }, actor);

		const item = await sourceItemService.createKey(
			project,
			{ keyName: 'title', namespace: 'checkout', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.id}/keys/${item.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'heading' });

		response.assertHeader('location', `/projects/${project.id}/translations`);

		const metadata = await KeyMetadata.findByOrFail('sourceItemId', item.id);

		assert.equal(metadata.namespace, 'checkout');
		assert.equal(metadata.keyName, 'heading');
	});

	test('moves a key without the disabled key name and rejects an occupied destination', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'source_item.update'], project);
		const actor = await UserFactory.create();

		await sourceItemService.createKey(project, { keyName: 'heading', namespace: 'taken', sourceText: 'Other' }, actor);

		const item = await sourceItemService.createKey(project, { keyName: 'heading', sourceText: 'Sign in' }, actor);
		const url = `/projects/${project.id}/keys/${item.id}`;

		const move = await client.put(url).loginAs(user).redirects(0).withCsrfToken().form({ namespace: 'new' });

		move.assertHeader('location', `/projects/${project.id}/translations`);

		const collision = await client
			.put(url)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ keyName: 'ignored', namespace: 'taken', description: 'Should roll back' });

		collision.assertInertiaPropsContains({
			errors: { keyName: 'A key with this name already exists in this namespace.' },
		});

		const metadata = await KeyMetadata.findByOrFail('sourceItemId', item.id);

		assert.equal(metadata.namespace, 'new');
		assert.equal(metadata.keyName, 'heading');
		assert.isNull(metadata.description);
	});

	test('updates the source text and creates a new translation version', async ({ client, assert }) => {
		const project = await ProjectFactory.create();

		await project.related('languages').create({ languageCode: project.defaultLanguage });

		const user = await createUserWithGrants(['project.view', 'source_item.update'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id)), keyName: 'auth.title', sourceText: 'Log in' });

		response.assertHeader('location', `/projects/${project.id}/translations`);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', project.defaultLanguage)
			.firstOrFail();

		assert.equal(sourceTranslation.text, 'Log in');
		assert.equal(sourceTranslation.versionNumber, 2);
	});

	test('clears key metadata fields and rejects updates to archived keys', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		await project.related('languages').create({ languageCode: project.defaultLanguage });
		const user = await createUserWithGrants(['project.view', 'source_item.update', 'source_item.archive'], project);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', namespace: 'auth', sourceText: 'Sign in', description: 'Login title' },
			user,
		);

		const clearResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.title', namespace: '', description: '' });

		clearResponse.assertHeader('location', `/projects/${project.id}/translations`);

		const metadata = await KeyMetadata.query().where('sourceItemId', sourceItem.id).firstOrFail();

		assert.equal(metadata.namespace, '');
		assert.isNull(metadata.description);

		await sourceItemService.archiveKey(sourceItem, 'No longer used', user);

		const archivedResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ ...(await editorVersion(project.id, sourceItem.id)), keyName: 'auth.title', sourceText: 'Changed' });

		archivedResponse.assertFlashMessage('error', 'Only active keys can be updated.');

		await sourceItem.refresh();

		assert.equal(sourceItem.lifecycleState, 'archived');
	});

	test('rejects renaming into a name that already exists as an inline field error', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.rename'], project);
		const actor = await UserFactory.create();

		await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);

		const second = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.subtitle', sourceText: 'Welcome back' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.id}/keys/${second.id}`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ keyName: 'auth.title', sourceText: 'Welcome back' });

		response.assertInertiaPropsContains({
			errors: { keyName: 'A key with this name already exists in this namespace.' },
		});
	});

	test('rejects key updates for a user without key.rename or source_item.update', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ keyName: 'auth.heading', sourceText: 'Sign in' });

		response.assertHeader('location', `/projects/${project.id}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('archives a key with a reason', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'source_item.archive'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/archive`)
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
		const user = await createUserWithGrants(['project.view', 'source_item.archive'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/archive`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ reason: '' });

		response.assertInertiaPropsContains({
			errors: { reason: 'The reason field must be defined' },
		});
	});

	test('rejects archiving a key for a user without the source_item.archive permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/archive`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ reason: 'No longer used' });

		response.assertHeader('location', `/projects/${project.id}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('trashes and restores a key', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'source_item.delete', 'source_item.archive'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const trashResponse = await client
			.delete(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		trashResponse.assertStatus(302);

		await sourceItem.refresh();

		assert.equal(sourceItem.lifecycleState, 'trashed');

		const restoreResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/restore`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		restoreResponse.assertStatus(302);

		await sourceItem.refresh();

		assert.equal(sourceItem.lifecycleState, 'active');
	});

	test('uses the same state-specific restore permission for the list and the write', async ({ client, assert }) => {
		const project = await ProjectFactory.create();
		const archiver = await createUserWithGrants(['project.view', 'source_item.archive'], project);
		const trasher = await createUserWithGrants(['project.view', 'source_item.delete'], project);
		const actor = await UserFactory.create();
		const archived = await sourceItemService.createKey(project, { keyName: 'archived', sourceText: 'Archive' }, actor);
		const trashed = await sourceItemService.createKey(project, { keyName: 'trashed', sourceText: 'Trash' }, actor);

		await sourceItemService.archiveKey(archived, 'No longer needed', actor);
		await sourceItemService.trashKey(trashed, actor);

		for (const scenario of [
			{ item: archived, state: 'archived', allowed: archiver, denied: trasher },
			{ item: trashed, state: 'trashed', allowed: trasher, denied: archiver },
		]) {
			const listUrl = `/projects/${project.id}/translations?state=${scenario.state}`;
			const restoreUrl = `/projects/${project.id}/keys/${scenario.item.id}/restore`;

			const deniedList = await client.get(listUrl).loginAs(scenario.denied).withInertia();

			deniedList.assertInertiaPropsContains({ keys: { data: [{ id: scenario.item.id, action: null }] } });

			const allowedList = await client.get(listUrl).loginAs(scenario.allowed).withInertia();

			allowedList.assertInertiaPropsContains({ keys: { data: [{ id: scenario.item.id, action: 'restore' }] } });

			const denied = await client.post(restoreUrl).loginAs(scenario.denied).withCsrfToken();

			denied.assertStatus(403);

			await scenario.item.refresh();

			assert.equal(scenario.item.lifecycleState, scenario.state);

			const allowed = await client.post(restoreUrl).loginAs(scenario.allowed).withCsrfToken().redirects(0);

			allowed.assertStatus(302);

			await scenario.item.refresh();

			assert.equal(scenario.item.lifecycleState, 'active');
		}
	});

	test('rejects trashing a key for a user without the source_item.delete permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);

		const response = await client
			.delete(`/projects/${project.id}/keys/${sourceItem.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		response.assertHeader('location', `/projects/${project.id}/translations`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});
});
