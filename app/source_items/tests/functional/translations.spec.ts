import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';
import { mock } from 'node:test';

import DomainEvent from '#common/models/domain_event';
import { DomainEventService } from '#common/services/domain_event_service';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { ProjectService } from '#projects/services/project_service';
import { editorVersion } from '#test-helpers/editor';
import { createUserWithGrants, grantRole } from '#test-helpers/grants';
import { builtInRole } from '#test-helpers/roles';
import { createFRTranslation } from '#test-helpers/translations';

import Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const projectService = await app.container.make(ProjectService);
const sourceItemService = await app.container.make(SourceItemService);

test.group('Translations', () => {
	test('requires authentication to list translations', async ({ client }) => {
		const project = await ProjectFactory.create();

		const response = await client.get(`/projects/${project.id}/translations`).redirects(0);

		response.assertHeader('location', '/login');
	});

	test('rejects a user without the project.view permission', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await UserFactory.create();

		const response = await client.get(`/projects/${project.id}/translations`).loginAs(user).redirects(0);

		response.assertHeader('location', `/projects/${project.id}`);
	});

	test('lists active keys with translations for the requested language', async ({ client }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();

		await sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in' }, actor });

		const response = await client
			.get(`/projects/${project.id}/translations`)
			.qs({ languages: 'en' })
			.loginAs(user)
			.withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('projects/translations/index');
		response.assertInertiaPropsContains({
			languages: ['en'],
			keys: { data: [{ keyName: 'auth.title', cells: { en: { text: 'Sign in' } } }] },
		});
	});

	test('excludes archived keys from the table', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }]);

		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.archiveKey({ sourceItem, reason: 'No longer used', actor });

		const response = await client
			.get(`/projects/${project.id}/translations`)
			.qs({ languages: 'en' })
			.loginAs(user)
			.withInertia();

		const props = response.body().props as { keys: { data: unknown[] } };

		assert.lengthOf(props.keys.data, 0);
	});

	test('filters keys by state', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }]);

		const user = await createUserWithGrants(['project.view'], project);
		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		});

		await sourceItemService.archiveKey({ sourceItem, reason: 'No longer used', actor });

		const response = await client
			.get(`/projects/${project.id}/translations`)
			.qs({ languages: 'en', state: 'archived' })
			.loginAs(user)
			.withInertia();

		response.assertInertiaPropsContains({ state: 'archived' });

		const props = response.body().props as { keys: { data: unknown[] } };

		assert.lengthOf(props.keys.data, 1);
	});

	test('defaults to active keys when no state is requested', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);

		const response = await client.get(`/projects/${project.id}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ state: 'active' });
	});

	test('exposes canCreate for a user with key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view', 'key.create'], project);

		const response = await client.get(`/projects/${project.id}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ canCreate: true });
	});

	test('hides canCreate for a user without key.create', async ({ client }) => {
		const project = await ProjectFactory.create();
		const user = await createUserWithGrants(['project.view'], project);

		const response = await client.get(`/projects/${project.id}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ canCreate: false });
	});

	test('falls back to all project languages when none are requested', async ({ client }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view'], project);

		const response = await client.get(`/projects/${project.id}/translations`).loginAs(user).withInertia();

		response.assertInertiaPropsContains({ languages: ['en', 'fr'] });
	});

	test('ignores language codes that are not part of the project', async ({ client }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view'], project);

		const response = await client
			.get(`/projects/${project.id}/translations`)
			.qs({ languages: 'en,de' })
			.loginAs(user)
			.withInertia();

		response.assertInertiaPropsContains({ languages: ['en'] });
	});

	test('creates and updates a target translation with version history', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});

		const createResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), text: 'Se connecter' });

		createResponse.assertHeader('location', `/projects/${project.id}/translations`);

		const translation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'fr')
			.firstOrFail();

		assert.equal(translation.text, 'Se connecter');
		assert.equal(translation.state, 'translated');
		assert.equal(translation.versionNumber, 1);
		assert.equal(translation.lastSourceVersionSeen, 1);
		assert.equal(translation.updatedBy, user.id);

		const firstVersion = await TranslationVersion.query().where('translationId', translation.id).firstOrFail();

		assert.equal(firstVersion.textBefore, null);
		assert.equal(firstVersion.textAfter, 'Se connecter');
		assert.equal(firstVersion.changeSource, 'manual_edit');

		const updateResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr`)
			.qs({ languages: 'fr' })
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), text: 'Connectez-vous' });

		updateResponse.assertHeader('location', `/projects/${project.id}/translations?languages=fr`);

		await translation.refresh();

		assert.equal(translation.text, 'Connectez-vous');
		assert.equal(translation.versionNumber, 2);

		const versions = await TranslationVersion.query()
			.where('translationId', translation.id)
			.orderBy('versionNumber', 'asc');

		assert.lengthOf(versions, 2);
		assert.equal(versions[1]?.textBefore, 'Se connecter');

		const event = await DomainEvent.query()
			.where('eventType', 'translation.updated')
			.andWhere('entityId', translation.id)
			.orderBy('id', 'desc')
			.firstOrFail();

		assert.equal(event.entityType, 'translation');
	});

	test('updates source text through the translation editor route', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'source_item.update'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});

		const response = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/en`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'en')), text: 'Log in', minorChange: true });

		response.assertHeader('location', `/projects/${project.id}/translations`);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'en')
			.firstOrFail();

		assert.equal(sourceTranslation.text, 'Log in');
		assert.equal(sourceTranslation.versionNumber, 2);

		const version = await TranslationVersion.query()
			.where('translationId', sourceTranslation.id)
			.andWhere('versionNumber', 2)
			.firstOrFail();

		assert.equal(version.reason, 'Minor source text edit');
	});

	test('opens and creates source text when the new default language has no translation', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'source_item.update'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});

		await projectService.setDefaultLanguage(project, 'fr');

		const editResponse = await client
			.get(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr/edit`)
			.loginAs(user)
			.withInertia();

		editResponse.assertStatus(200);
		editResponse.assertInertiaPropsContains({
			state: 'active',
			filters: {},
			modal: {
				component: 'projects/translations/edit',
				props: { sourceMode: true, keyItem: { sourceText: '' }, canEdit: true },
			},
		});

		const updateResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), text: 'Se connecter' });

		updateResponse.assertHeader('location', `/projects/${project.id}/translations`);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'fr')
			.firstOrFail();

		assert.equal(sourceTranslation.text, 'Se connecter');
		assert.equal(sourceTranslation.versionNumber, 1);
	});

	test('rejects source and target forms opened before the default language changed', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);

		const user = await createUserWithGrants(
			['project.view', 'key.create', 'source_item.update', 'translation.update', 'translation.review'],
			project,
		);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});
		const german = await createFRTranslation(item, { languageCode: 'de', text: 'Anmelden' });

		await projectService.setDefaultLanguage(project, 'fr');

		const base = `/projects/${project.id}/keys/${item.id}/translations`;
		const message = 'The project’s default language changed. Reopen the editor before submitting again.';

		for (const language of ['en', 'fr', 'de']) {
			const response = await client
				.put(`${base}/${language}`)
				.loginAs(user)
				.withCsrfToken()
				.redirects(0)
				.form({ expectedDefaultLanguage: 'en', text: 'Stale text' });

			response.assertFlashMessage('error', message);
		}

		const review = await client
			.post(`${base}/de/review`)
			.loginAs(user)
			.withCsrfToken()
			.redirects(0)
			.form({ expectedDefaultLanguage: 'en' });

		review.assertFlashMessage('error', message);

		const create = await client
			.post(`/projects/${project.id}/keys`)
			.loginAs(user)
			.withCsrfToken()
			.redirects(0)
			.form({ expectedDefaultLanguage: 'en', keyName: 'stale.key', sourceText: 'Stale text' });

		create.assertFlashMessage('error', message);

		await assert.rejects(
			async () =>
				sourceItemService.updateSourceText({
					project,
					sourceItem: item,
					newText: 'Late stale write',
					actor: user,
					options: { minorChange: false },
				}),
			/default language changed/,
		);

		const translations = await Translation.query().where('sourceItemId', item.id).orderBy('languageCode');

		assert.deepEqual(
			translations.map(({ languageCode, text }) => [languageCode, text]),
			[
				['de', 'Anmelden'],
				['en', 'Sign in'],
			],
		);

		await german.refresh();

		assert.equal(german.state, 'translated');
		assert.equal(german.versionNumber, 1);
	});

	test('requires a current editor version for the first target save and rejects competing saves and reviews', async ({
		client,
		assert,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update', 'translation.review'], project);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});
		const url = `/projects/${project.id}/keys/${item.id}/translations/fr`;
		const missing = await editorVersion(project.id, item.id, 'fr');
		const save = (fields: Record<string, string>) =>
			client.put(url).loginAs(user).withCsrfToken().redirects(0).form(fields);

		const unversioned = await save({ text: 'Old form' });

		unversioned.assertFlashMessage(
			'error',
			'This form needs the latest editor values. Load them before submitting again.',
		);

		const first = await save({ ...missing, text: 'Premier' });

		first.assertFlashMessage('success', 'Translation updated');

		const stale = await save({ ...missing, text: 'Second' });

		stale.assertFlashMessage(
			'error',
			'The saved translation or its review state changed. Load the latest values before submitting again.',
		);

		const original = await editorVersion(project.id, item.id, 'fr');
		const updated = await save({ ...original, text: 'Titre' });

		updated.assertFlashMessage('success', 'Translation updated');

		const review = await client.post(`${url}/review`).loginAs(user).withCsrfToken().redirects(0).form(original);

		review.assertFlashMessage(
			'error',
			'The saved translation or its review state changed. Load the latest values before submitting again.',
		);

		const translation = await Translation.query()
			.where('sourceItemId', item.id)
			.where('languageCode', 'fr')
			.firstOrFail();

		assert.equal(translation.text, 'Titre');
		assert.equal(translation.state, 'translated');
		assert.equal(translation.versionNumber, 2);
		assert.lengthOf(await TranslationVersion.query().where('translationId', translation.id), 2);
		assert.lengthOf(await DomainEvent.query().where('entityType', 'translation').where('entityId', translation.id), 2);
	});

	test('target saves allow a source review but catch source text edits even if the text is restored', async ({
		client,
	}) => {
		const project = await ProjectFactory.create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update', 'translation.review'], project);
		const item = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});
		const url = `/projects/${project.id}/keys/${item.id}/translations/fr`;
		const translations = await app.container.make(TranslationService);
		const opened = await editorVersion(project.id, item.id, 'fr');

		await translations.reviewDecision({
			decision: 'review',
			project,
			sourceItem: item,
			languageCode: 'en',
			actor: user,
		});

		const update = await client
			.put(url)
			.loginAs(user)
			.withCsrfToken()
			.redirects(0)
			.form({ ...opened, text: 'Titre' });

		update.assertFlashMessage('success', 'Translation updated');

		const current = await editorVersion(project.id, item.id, 'fr');

		await sourceItemService.updateSourceText({
			project,
			sourceItem: item,
			newText: 'Changed',
			actor: user,
			options: { minorChange: true },
		});
		await sourceItemService.updateSourceText({
			project,
			sourceItem: item,
			newText: 'Title',
			actor: user,
			options: { minorChange: true },
		});

		const stale = await client.post(`${url}/review`).loginAs(user).withCsrfToken().redirects(0).form(current);

		stale.assertFlashMessage('error', 'The source text changed. Load the latest values before submitting again.');
	});

	test('allows a translator to edit only assigned languages', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);

		const user = await UserFactory.create();
		const role = await builtInRole('translator');

		await grantRole({ user, role, project, languages: ['fr'] });

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});

		const list = await client
			.get(`/projects/${project.id}/translations`)
			.qs({ languages: 'de,fr' })
			.loginAs(user)
			.withInertia();

		list.assertInertiaPropsContains({
			languages: ['de', 'fr'],
			keys: {
				data: [
					{
						id: sourceItem.id,
						cells: {
							de: { text: '', canEdit: false },
							fr: { text: '', canEdit: true },
							en: { text: 'Sign in', canEdit: false },
						},
					},
				],
			},
		});

		const allowedResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), text: 'Se connecter' });

		allowedResponse.assertHeader('location', `/projects/${project.id}/translations`);

		const deniedResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/de`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'de')), text: 'Anmelden' });

		deniedResponse.assertHeader('location', `/projects/${project.id}/translations`);
		deniedResponse.assertFlashMessage('error', "You don't have permission to edit this language.");

		assert.isNull(
			await Translation.query().where('sourceItemId', sourceItem.id).andWhere('languageCode', 'de').first(),
		);
	});

	test('rejects editing the source language and archived keys', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update', 'source_item.archive'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: user,
		});

		const sourceResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/en`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'en')), text: 'Log in' });

		sourceResponse.assertFlashMessage('error', "You don't have permission to edit source text.");

		await sourceItemService.archiveKey({ sourceItem, reason: 'No longer used', actor: user });

		const archivedResponse = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), text: 'Se connecter' });

		archivedResponse.assertFlashMessage('error', 'Only active keys can be translated.');
		assert.isNull(
			await Translation.query().where('sourceItemId', sourceItem.id).andWhere('languageCode', 'fr').first(),
		);
	});

	test('allows translations over the key character limit', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 5 },
			actor: user,
		});

		const response = await client
			.put(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), text: 'Too long' });

		response.assertHeader('location', `/projects/${project.id}/translations`);

		const translation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'fr')
			.firstOrFail();

		assert.equal(translation.text, 'Too long');
	});

	test('keeps visible source text validation on the form', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').create({ languageCode: 'en' });

		const user = await createUserWithGrants(['project.view', 'source_item.update'], project);
		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});

		const response = await client
			.put(`/projects/${project.id}/keys/${key.id}/translations/en`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form({ ...(await editorVersion(project.id, key.id, 'en')), text: '' });

		response.assertInertiaComponent('projects/translations/index');
		assert.property(response.inertiaProps.errors, 'text');
		response.assertFlashMissing('error');
	});

	test('rolls back a failed write and sends the exception to the HTTP error handler', async ({
		client,
		assert,
		cleanup,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await createUserWithGrants(['project.view', 'translation.update'], project);
		const key = await sourceItemService.createKey({
			project,
			data: { keyName: 'title', sourceText: 'Title' },
			actor: user,
		});
		const translation = await createFRTranslation(key, { text: 'Original' });
		const failEventWrite = mock.method(DomainEventService.prototype, 'recordMany', async () => {
			throw new Error('Simulated storage failure');
		});

		cleanup(() => failEventWrite.mock.restore());

		const response = await client
			.put(`/projects/${project.id}/keys/${key.id}/translations/fr`)
			.loginAs(user)
			.withCsrfToken()
			.redirects(0)
			.form({ ...(await editorVersion(project.id, key.id, 'fr')), text: 'New text' });

		response.assertStatus(500);
		response.assertFlashMissing('error');

		await translation.refresh();

		assert.equal(translation.text, 'Original');
		assert.equal(translation.versionNumber, 1);
		assert.isNull(
			await TranslationVersion.query().where('translationId', translation.id).where('versionNumber', 2).first(),
		);
	});

	test('reviews and approves a target translation through the action routes', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const reviewer = await createUserWithGrants(['project.view', 'translation.review', 'translation.approve'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: reviewer,
		});
		const translation = await createFRTranslation(sourceItem);

		const rejectedApproval = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr/approve`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'fr'));

		rejectedApproval.assertFlashMessage('error', 'Cannot approve a translation in the translated state.');

		await translation.refresh();

		assert.equal(translation.state, 'translated');

		const reviewResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr/review`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'fr'));

		reviewResponse.assertHeader('location', `/projects/${project.id}/translations`);
		reviewResponse.assertFlashMessage('success', 'Translation marked as reviewed');

		await translation.refresh();

		assert.equal(translation.state, 'reviewed');
		assert.equal(translation.reviewedBy, reviewer.id);

		const approveResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr/approve`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'fr'));

		approveResponse.assertHeader('location', `/projects/${project.id}/translations`);
		approveResponse.assertFlashMessage('success', 'Translation approved');

		await translation.refresh();

		assert.equal(translation.state, 'approved');
		assert.equal(translation.approvedBy, reviewer.id);
	});

	test('enforces reviewer language assignments and review permissions', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);

		const reviewer = await UserFactory.create();
		const role = await builtInRole('reviewer');
		await grantRole({ user: reviewer, role, project, languages: ['fr'] });

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: reviewer,
		});
		const germanTranslation = await createFRTranslation(sourceItem, { languageCode: 'de', text: 'Anmelden' });

		await createFRTranslation(sourceItem);

		const list = await client.get(`/projects/${project.id}/translations`).loginAs(reviewer).withInertia();

		list.assertInertiaPropsContains({
			keys: {
				data: [
					{
						id: sourceItem.id,
						cells: { de: { reviewDecisions: [] }, fr: { reviewDecisions: ['review'] } },
					},
				],
			},
		});

		const deniedResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/de/review`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'de'));

		deniedResponse.assertHeader('location', `/projects/${project.id}/translations`);
		deniedResponse.assertFlashMessage('error', "You don't have permission to review this language.");

		await germanTranslation.refresh();

		assert.equal(germanTranslation.state, 'translated');

		const translator = await createUserWithGrants(['project.view', 'translation.update'], project);

		const unauthorizedResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr/review`)
			.loginAs(translator)
			.redirects(0)
			.withCsrfToken()
			.form(await editorVersion(project.id, sourceItem.id, 'fr'));

		unauthorizedResponse.assertHeader('location', `/projects/${project.id}/translations`);
	});

	test('sends a reviewed translation back to translated', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const reviewer = await createUserWithGrants(['project.view', 'translation.review'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: reviewer,
		});
		const translation = await createFRTranslation(sourceItem, { state: 'reviewed' });

		const response = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/fr/request-changes`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.form({ ...(await editorVersion(project.id, sourceItem.id, 'fr')), reason: 'Use the formal phrasing.' });

		response.assertHeader('location', `/projects/${project.id}/translations`);
		response.assertFlashMessage('success', 'Changes requested');

		await translation.refresh();

		assert.equal(translation.state, 'translated');

		const version = await TranslationVersion.query().where('translationId', translation.id).firstOrFail();

		assert.equal(version.reason, 'Use the formal phrasing.');
		assert.equal(version.changedBy, reviewer.id);
		assert.equal(version.stateBefore, 'reviewed');
		assert.equal(version.stateAfter, 'translated');

		const event = await DomainEvent.query()
			.where('entityType', 'translation')
			.where('entityId', translation.id)
			.where('eventType', 'translation.updated')
			.firstOrFail();

		assert.equal(event.actorId, reviewer.id);
		assert.equal(event.metadata.reason, 'Use the formal phrasing.');
	});

	test('reviews and approves source text without changing target translations', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const reviewer = await createUserWithGrants(['project.view', 'translation.review', 'translation.approve'], project);
		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: reviewer,
		});
		const target = await createFRTranslation(sourceItem);
		const source = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'en')
			.firstOrFail();

		const reviewResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/en/review`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'en'));

		reviewResponse.assertFlashMessage('success', 'Source text marked as reviewed');

		const approveResponse = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/en/approve`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'en'));

		approveResponse.assertFlashMessage('success', 'Source text approved');

		await source.refresh();

		assert.equal(source.state, 'approved');
		assert.equal(source.approvedBy, reviewer.id);

		await target.refresh();

		assert.equal(target.state, 'translated');
		assert.equal(target.versionNumber, 1);
	});

	test('rejects source review from a reviewer assigned only to other languages', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const reviewer = await UserFactory.create();
		const role = await builtInRole('reviewer');

		await grantRole({ user: reviewer, role, project, languages: ['fr'] });

		const sourceItem = await sourceItemService.createKey({
			project,
			data: { keyName: 'auth.title', sourceText: 'Sign in' },
			actor: reviewer,
		});

		const response = await client
			.post(`/projects/${project.id}/keys/${sourceItem.id}/translations/en/review`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/translations`)
			.form(await editorVersion(project.id, sourceItem.id, 'en'));

		response.assertFlashMessage('error', "You don't have permission to review this language.");

		const source = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'en')
			.firstOrFail();

		assert.equal(source.state, 'translated');
	});
});
