import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { createUserWithGrants } from '#test-helpers/grants';

import { DiscussionService } from '../../services/discussion_service.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const sourceItems = await app.container.make(SourceItemService);
const discussions = await app.container.make(DiscussionService);

test.group('Editor discussions', () => {
	test('keeps unsaved translation text while posting and replying', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany(['en', 'fr'].map((languageCode) => ({ languageCode })));

		const actor = await createUserWithGrants(
			['project.view', 'translation.update', 'comment.create', 'comment.resolve'],
			project,
		);

		await sourceItems.createKey({ project, actor, data: { keyName: 'title', sourceText: 'Title' } });

		await visit(route('home'));
		await browserContext.loginAs(actor);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		await page.getByRole('link', { name: 'Edit title in French (fr)' }).click();

		const draft = page.getByLabel('Translation', { exact: true });

		await draft.fill('Unsaved translation');
		await page.getByRole('tab', { name: 'Editor', exact: true }).focus();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('Enter');

		assert.equal(await page.getByRole('tab', { name: 'Comments', exact: true }).getAttribute('aria-selected'), 'true');

		await page.getByLabel('New discussion').fill('Can you clarify this heading?');
		await page.getByRole('tab', { name: 'History', exact: true }).click();
		await page.getByRole('tab', { name: 'Comments', exact: true }).click();

		assert.equal(await page.getByLabel('New discussion').inputValue(), 'Can you clarify this heading?');

		await page.getByRole('button', { name: 'Post comment' }).click();
		await page.getByText('Can you clarify this heading?', { exact: true }).waitFor();

		const openThread = page.getByRole('button', { name: /Open thread by/ });
		const openMessage = page.getByText('Can you clarify this heading?', { exact: true });

		assert.equal(await openThread.getAttribute('aria-expanded'), 'true');

		await openThread.click();
		await openMessage.waitFor({ state: 'hidden' });

		assert.equal(await page.getByRole('button', { name: 'Resolve', exact: true }).count(), 0);

		await openThread.focus();
		await page.keyboard.press('Enter');
		await openMessage.waitFor();
		await page.getByRole('button', { name: 'Resolve', exact: true }).waitFor();

		assert.equal(await draft.inputValue(), 'Unsaved translation');

		await page.getByRole('button', { name: 'Reply', exact: true }).click();
		await page.getByLabel('Reply to comment').fill('It is the title.');
		await page.getByRole('button', { name: 'Send reply' }).click();
		await page.getByText('It is the title.', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Resolve', exact: true }).click();

		const resolvedThread = page.getByRole('button', { name: /Resolved thread by/ });

		await resolvedThread.click();
		await page.getByRole('button', { name: 'Unresolve', exact: true }).click();
		await openMessage.waitFor();
		await page.getByRole('tab', { name: 'Editor', exact: true }).click();

		assert.equal(await draft.inputValue(), 'Unsaved translation');

		await page.getByRole('button', { name: 'Cancel', exact: true }).click();
		await page.getByRole('link', { name: 'Comments for title in French (fr) (1 open thread)', exact: true }).click();
		await page.getByText('Can you clarify this heading?', { exact: true }).waitFor();
	});

	test('lets viewers open discussions with the keyboard and filter the editor', async ({
		visit,
		route,
		browserContext,
		assert,
	}) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany(['en', 'fr'].map((languageCode) => ({ languageCode })));

		const author = await createUserWithGrants(['project.view', 'comment.create', 'comment.resolve'], project);
		const viewer = await createUserWithGrants(['project.view'], project);
		const item = await sourceItems.createKey({
			project,
			actor: author,
			data: { keyName: 'title', sourceText: 'Title' },
		});

		await sourceItems.createKey({ project, actor: author, data: { keyName: 'other', sourceText: 'Other' } });
		await discussions.write(
			{ project, itemId: item.id, actor: author },
			{ kind: 'create', languageCode: 'en', body: 'Item context' },
		);

		await visit(route('home'));
		await browserContext.loginAs(viewer);

		const page = await visit(route('projects.translations.index', { projectId: project.id }));

		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByRole('combobox', { name: 'Discussions' }).click();
		await page.getByRole('option', { name: 'Open threads' }).click();
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		await page.getByText('1 key', { exact: true }).waitFor();

		const link = page.getByRole('link', { name: 'Comments for title in English (en) (1 open thread)', exact: true });

		await link.focus();
		await page.keyboard.press('Enter');
		await page.getByText('Item context', { exact: true }).waitFor();

		assert.equal(await page.getByRole('button', { name: 'Post comment' }).count(), 0);
		assert.equal(await page.getByRole('button', { name: 'Resolve', exact: true }).count(), 0);
	});
});
