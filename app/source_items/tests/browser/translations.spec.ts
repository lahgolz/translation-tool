// oxlint-disable unbound-method

import Translation from '#source_items/models/translation';
import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Project from '#projects/models/project';
import { grantMembership } from '#test-helpers/grants';

import SourceItemService from '../../services/source_item_service.ts';

const sourceItemService = await app.container.make(SourceItemService);

async function createAuthorizedUser(project: Project) {
	const user = await UserFactory.create();
	await grantMembership(
		user,
		[
			'project.view',
			'key.create',
			'key.rename',
			'source_item.update',
			'source_item.archive',
			'source_item.delete',
			'translation.update',
		],
		project,
	);

	return user;
}

test.group('Translations (browser)', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('opens a key from the translations table and edits it in a modal', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').create({ languageCode: 'en' });

		await visit(route('home'));

		const user = await createAuthorizedUser(project);
		await browserContext.loginAs(user);

		const actor = await UserFactory.create();
		await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);

		const showPage = await visit(route('projects.show', { slug: project.slug }));

		await showPage.getByRole('link', { name: 'English | English (en)' }).click();
		await showPage.assertUrlContains(`/projects/${project.slug}/translations`);
		await showPage.assertTextContains('body', 'auth.title');

		const keyCell = showPage.getByRole('cell', { name: 'auth.title', exact: true });
		// const box = await keyCell.boundingBox();
		await keyCell.click(/* { position: { x: (box?.width ?? 0) - 4, y: (box?.height ?? 0) - 4 } } */);
		await showPage.assertNotExists(showPage.getByLabel('Source text'));
		await showPage.getByLabel('Key name').fill('auth.heading');
		await showPage.getByRole('button', { name: 'Save changes' }).click();

		await showPage.assertTextContains('body', 'auth.heading');
	});

	test('creates, archives, and restores a key from the translations page', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').create({ languageCode: 'en' });

		await visit(route('home'));

		const user = await createAuthorizedUser(project);
		await browserContext.loginAs(user);

		const indexPage = await visit(route('projects.translations.index', { slug: project.slug }));

		await indexPage.getByRole('button', { name: 'New key' }).click();
		await indexPage.getByLabel('Key name').fill('auth.title');
		await indexPage.getByLabel('Source text').fill('Sign in');
		await indexPage.getByRole('button', { name: 'Create key' }).click();

		await indexPage.assertTextContains('body', 'auth.title');

		await indexPage.getByRole('button', { name: 'Archive' }).click();
		await indexPage.getByLabel('Reason').fill('No longer used');
		await indexPage.getByRole('button', { name: 'Archive key' }).click();

		await indexPage.assertTextContains('body', 'archived');

		await indexPage.goto(route('projects.translations.index', { slug: project.slug }, { qs: { state: 'archived' } }));
		await indexPage.assertTextContains('body', 'auth.title');

		await indexPage.getByRole('button', { name: 'Restore' }).click();

		await indexPage.goto(route('projects.translations.index', { slug: project.slug }));
		await indexPage.assertTextContains('body', 'auth.title');
	});

	test('edits a target-language translation from the translations table', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createAuthorizedUser(project);
		await browserContext.loginAs(user);

		const actor = await UserFactory.create();
		await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 5 },
			actor,
		);
		const indexPage = await visit(
			route('projects.translations.index', { slug: project.slug }, { qs: { languages: 'en,fr' } }),
		);

		const targetCell = indexPage.getByRole('cell', { name: '—', exact: true });
		const targetBox = await targetCell.boundingBox();
		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});
		await indexPage.getByLabel('Translation').fill('Se connecter');
		await indexPage.assertTextContains('body', 'characters over the limit');
		await indexPage.getByRole('button', { name: 'Save translation' }).click();

		await indexPage.assertTextContains('body', 'Se connecter');
		await indexPage.assertNotVisible('.im-dialog');
	});

	test('edits source text from the translations table', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createAuthorizedUser(project);
		await browserContext.loginAs(user);

		const actor = await UserFactory.create();
		await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in', characterLimit: 5 },
			actor,
		);
		const indexPage = await visit(
			route('projects.translations.index', { slug: project.slug }, { qs: { languages: 'en,fr' } }),
		);

		const sourceCell = indexPage.getByRole('cell', { name: /^Sign in/ });
		const sourceBox = await sourceCell.boundingBox();
		await sourceCell.click({
			position: {
				x: Math.max((sourceBox?.width ?? 16) - 8, 1),
				y: Math.max((sourceBox?.height ?? 16) - 8, 1),
			},
		});
		await indexPage.getByLabel('Source text').fill('Log in');
		await indexPage.getByRole('button', { name: 'Save source text' }).click();

		await indexPage.assertTextContains('body', 'Log in');
		await indexPage.assertNotVisible('.im-dialog');
	});

	test('reviews and approves a translation from the editor modal', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const reviewer = await UserFactory.create();
		await grantMembership(reviewer, ['project.view', 'translation.review', 'translation.approve'], project);
		await browserContext.loginAs(reviewer);

		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'translated',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const indexPage = await visit(
			route('projects.translations.index', { slug: project.slug }, { qs: { languages: 'en,fr' } }),
		);
		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();
		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		await indexPage.getByRole('button', { name: 'Mark as reviewed' }).click();
		await indexPage.assertNotVisible('.im-dialog');

		const reviewedCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		await reviewedCell.getByLabel('Reviewed').hover();
		await indexPage.assertTextContains('body', 'Reviewed');
		const reviewedBox = await reviewedCell.boundingBox();
		await reviewedCell.click({
			position: {
				x: Math.max((reviewedBox?.width ?? 16) - 8, 1),
				y: Math.max((reviewedBox?.height ?? 16) - 8, 1),
			},
		});
		await indexPage.getByRole('button', { name: 'Approve translation' }).click();
		await indexPage.assertNotVisible('.im-dialog');
		await reviewedCell.getByLabel('Approved').hover();
		await indexPage.assertTextContains('body', 'Approved');
	});

	test('keeps an editor open when a text selection is dragged outside the modal', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createAuthorizedUser(project);
		await browserContext.loginAs(user);

		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'translated',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const indexPage = await visit(
			route('projects.translations.index', { slug: project.slug }, { qs: { languages: 'fr' } }),
		);
		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();
		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		const textarea = indexPage.getByLabel('Translation');
		await textarea.fill('Unsaved draft');
		const textareaBox = await textarea.boundingBox();

		if (textareaBox === null) {
			throw new Error('Textarea bounding box is null');
		}

		await indexPage.mouse.move(textareaBox.x + 12, textareaBox.y + 16);
		await indexPage.mouse.down();
		await indexPage.mouse.move(1, 1, { steps: 6 });
		await indexPage.mouse.up();

		await indexPage.assertVisible('.im-dialog');
		assert.equal(await textarea.inputValue(), 'Unsaved draft');
		await indexPage.getByRole('button', { name: 'Close' }).click();
		await indexPage.assertNotVisible('.im-dialog');
	});

	test('keeps long translation content scrollable within the viewport', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const user = await createAuthorizedUser(project);
		await browserContext.loginAs(user);

		const actor = await UserFactory.create();
		const sourceText = 'A long source sentence that should remain readable within the translation editor. '.repeat(40);
		const sourceItem = await sourceItemService.createKey(project, { keyName: 'auth.title', sourceText }, actor);
		await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'translated',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const indexPage = await visit(
			route('projects.translations.index', { slug: project.slug }, { qs: { languages: 'fr' } }),
		);
		await indexPage.setViewportSize({ width: 375, height: 480 });
		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();
		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		const textarea = indexPage.getByLabel('Translation');
		await textarea.fill(
			Array.from({ length: 60 }, (_, index) => `Line ${index + 1}: a long translation draft`).join('\n'),
		);

		const panelBounds = await indexPage.locator('.im-panel').boundingBox();

		if (panelBounds === null) {
			throw new Error('Panel bounding box is null');
		}

		assert.isTrue(panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= 375);
		assert.isTrue(panelBounds.y >= 0 && panelBounds.y + panelBounds.height <= 480);
		assert.isTrue(panelBounds.height <= 448);
		const panelIsScrollable = await indexPage.locator('.im-panel').evaluate((panel) => {
			const element = panel as { clientHeight: number; scrollHeight: number };

			return element.scrollHeight > element.clientHeight;
		});
		assert.isTrue(panelIsScrollable);
		const textareaBounds = await textarea.boundingBox();

		if (textareaBounds === null) {
			throw new Error('Textarea bounding box is null');
		}

		assert.isTrue(textareaBounds.height <= 200);

		const saveButton = indexPage.getByRole('button', { name: 'Save translation' });
		await saveButton.scrollIntoViewIfNeeded();
		assert.isTrue(await saveButton.isVisible());
	});

	test('closes the editor modal after requesting changes', async ({ visit, route, browserContext }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();
		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		await visit(route('home'));

		const reviewer = await UserFactory.create();
		await grantMembership(reviewer, ['project.view', 'translation.review'], project);
		await browserContext.loginAs(reviewer);

		const actor = await UserFactory.create();
		const sourceItem = await sourceItemService.createKey(
			project,
			{ keyName: 'auth.title', sourceText: 'Sign in' },
			actor,
		);
		await Translation.create({
			sourceItemId: sourceItem.id,
			languageCode: 'fr',
			text: 'Se connecter',
			state: 'reviewed',
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		});

		const indexPage = await visit(
			route('projects.translations.index', { slug: project.slug }, { qs: { languages: 'fr' } }),
		);
		const targetCell = indexPage.getByRole('cell', { name: /Se connecter/ });
		const targetBox = await targetCell.boundingBox();
		await targetCell.click({
			position: {
				x: Math.max((targetBox?.width ?? 16) - 8, 1),
				y: Math.max((targetBox?.height ?? 16) - 8, 1),
			},
		});

		await indexPage.getByRole('button', { name: 'Send back for changes' }).click();
		await indexPage.assertNotVisible('.im-dialog');
		await targetCell.getByLabel('Translated').hover();
		await indexPage.assertTextContains('body', 'Translated');
	});
});
