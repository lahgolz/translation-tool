import DomainEvent from '#source_items/models/domain_event';
import Translation from '#source_items/models/translation';
import TranslationVersion from '#source_items/models/translation_version';
import SourceItemService from '#source_items/services/source_item_service';
import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Membership from '#memberships/models/membership';
import Project from '#projects/models/project';
import ProjectService from '#projects/services/project_service';
import { grantMembership } from '#test-helpers/grants';
import User from '#users/models/user';

const projectService = await app.container.make(ProjectService);
const sourceItemService = await app.container.make(SourceItemService);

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

	test('creates and updates a target translation with version history', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createAuthorizedUser('translator-edit@example.com', project, [
			'project.view',
			'translation.update',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			user,
		);

		const createResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ text: 'Se connecter' });

		createResponse.assertHeader('location', `/projects/${project.slug}/translations`);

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

		await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ text: 'Connectez-vous' });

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
		const user = await createAuthorizedUser('source-editor@example.com', project, [
			'project.view',
			'source_item.update',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			user,
		);

		const response = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/en`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ text: 'Log in', minorChange: true });

		response.assertHeader('location', `/projects/${project.slug}/translations`);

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
		const user = await createAuthorizedUser('source-after-language-change@example.com', project, [
			'project.view',
			'source_item.update',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			user,
		);

		await projectService.setDefaultLanguage(project, 'fr');

		const editResponse = await client
			.get(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr/edit`)
			.loginAs(user)
			.withInertia();
		editResponse.assertStatus(200);
		assert.equal(editResponse.body().props.modal.component, 'projects/translations/edit');

		const updateResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ text: 'Se connecter' });

		updateResponse.assertHeader('location', `/projects/${project.slug}/translations`);

		const sourceTranslation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'fr')
			.firstOrFail();
		assert.equal(sourceTranslation.text, 'Se connecter');
		assert.equal(sourceTranslation.versionNumber, 1);
	});

	test('allows a translator to edit only assigned languages', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project
			.related('languages')
			.createMany([{ languageCode: 'en' }, { languageCode: 'fr' }, { languageCode: 'de' }]);
		const user = await User.create({ email: 'scoped-translator@example.com', password: 'secret123' });
		const role = await Acl.role().create({ slug: 'translator', title: 'Translator' });
		await Acl.role(role).sync(['project.view', 'translation.update']);
		const membership = await Membership.create({ userId: user.id, projectId: project.id, roleId: Number(role.id) });
		await membership.related('languages').create({ languageCode: 'fr' });
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			user,
		);

		const allowedResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ text: 'Se connecter' });
		allowedResponse.assertHeader('location', `/projects/${project.slug}/translations`);

		const deniedResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/de`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`)
			.form({ text: 'Anmelden' });
		deniedResponse.assertHeader('location', `/projects/${project.slug}/translations`);
		deniedResponse.assertFlashMessage('error', "You don't have permission to edit this language.");

		assert.isNull(
			await Translation.query().where('sourceItemId', sourceItem.id).andWhere('languageCode', 'de').first(),
		);
	});

	test('rejects editing the source language and archived keys', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createAuthorizedUser('translation-guards@example.com', project, [
			'project.view',
			'translation.update',
			'source_item.archive',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			user,
		);

		const sourceResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/en`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`)
			.form({ text: 'Log in' });
		sourceResponse.assertFlashMessage('error', "You don't have permission to edit source text.");

		await sourceItemService.archiveKey(sourceItem, 'No longer used', user);

		const archivedResponse = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`)
			.form({ text: 'Se connecter' });
		archivedResponse.assertFlashMessage('error', 'Only active keys can be translated.');
		assert.isNull(
			await Translation.query().where('sourceItemId', sourceItem.id).andWhere('languageCode', 'fr').first(),
		);
	});

	test('allows translations over the key character limit', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const user = await createAuthorizedUser('limited-translator@example.com', project, [
			'project.view',
			'translation.update',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 5 },
			user,
		);

		const response = await client
			.put(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`)
			.form({ text: 'Too long' });

		response.assertHeader('location', `/projects/${project.slug}/translations`);

		const translation = await Translation.query()
			.where('sourceItemId', sourceItem.id)
			.andWhere('languageCode', 'fr')
			.firstOrFail();
		assert.equal(translation.text, 'Too long');
	});

	test('reviews and approves a target translation through the action routes', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const reviewer = await createAuthorizedUser('reviewer-actions@example.com', project, [
			'project.view',
			'translation.review',
			'translation.approve',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			reviewer,
		);
		const translation = await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'translated',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const reviewResponse = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr/review`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`);
		reviewResponse.assertHeader('location', `/projects/${project.slug}/translations`);
		reviewResponse.assertFlashMessage('success', 'Translation marked as reviewed');

		await translation.refresh();
		assert.equal(translation.state, 'reviewed');
		assert.equal(translation.reviewedBy, reviewer.id);

		const approveResponse = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr/approve`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`);
		approveResponse.assertHeader('location', `/projects/${project.slug}/translations`);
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
		const reviewer = await User.create({ email: 'scoped-reviewer@example.com', password: 'secret123' });
		const role = await Acl.role().create({ slug: 'reviewer', title: 'Reviewer' });
		await Acl.role(role).sync(['project.view', 'translation.review', 'translation.approve']);
		const membership = await Membership.create({ userId: reviewer.id, projectId: project.id, roleId: Number(role.id) });
		await membership.related('languages').create({ languageCode: 'fr' });
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			reviewer,
		);
		const germanTranslation = await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'de',
			text: 'Anmelden',
			state: 'translated',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const deniedResponse = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/translations/de/review`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.header('referer', `/projects/${project.slug}/translations`);
		deniedResponse.assertHeader('location', `/projects/${project.slug}/translations`);
		deniedResponse.assertFlashMessage('error', "You don't have permission to review this language.");

		await germanTranslation.refresh();
		assert.equal(germanTranslation.state, 'translated');

		const translator = await createAuthorizedUser('translator-no-review@example.com', project, [
			'project.view',
			'translation.update',
		]);
		const unauthorizedResponse = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr/review`)
			.loginAs(translator)
			.redirects(0)
			.withCsrfToken();
		unauthorizedResponse.assertHeader('location', `/projects/${project.slug}/translations`);
	});

	test('sends a reviewed translation back to translated', async ({ client, assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		const reviewer = await createAuthorizedUser('reviewer-request-changes@example.com', project, [
			'project.view',
			'translation.review',
		]);
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			reviewer,
		);
		const translation = await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'reviewed',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const response = await client
			.post(`/projects/${project.slug}/keys/${sourceItem.id}/translations/fr/request-changes`)
			.loginAs(reviewer)
			.redirects(0)
			.withCsrfToken()
			.form({ reason: 'Use the formal phrasing.' });
		response.assertHeader('location', `/projects/${project.slug}/translations`);
		response.assertFlashMessage('success', 'Changes requested');

		await translation.refresh();
		assert.equal(translation.state, 'translated');
		const version = await TranslationVersion.query().where('translationId', translation.id).firstOrFail();
		assert.equal(version.reason, 'Use the formal phrasing.');
	});
});
