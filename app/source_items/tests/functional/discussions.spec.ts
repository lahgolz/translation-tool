import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';
import { mock } from 'node:test';

import DomainEvent from '#common/models/domain_event';
import { DomainEventService } from '#common/services/domain_event_service';
import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { ProjectService } from '#projects/services/project_service';
import { createUserWithGrants, grantRole } from '#test-helpers/grants';
import { builtInRole } from '#test-helpers/roles';

import Comment from '../../models/comment.ts';
import DiscussionThread from '../../models/discussion_thread.ts';
import Translation from '../../models/translation.ts';
import TranslationVersion from '../../models/translation_version.ts';
import { ImportService, type ImportRequest } from '../../services/import_service.ts';
import { SourceItemService } from '../../services/source_item_service.ts';
import { TranslationService } from '../../services/translation_service.ts';

const sourceItems = await app.container.make(SourceItemService);
const translations = await app.container.make(TranslationService);
const projects = await app.container.make(ProjectService);
const imports = await app.container.make(ImportService);

async function setup() {
	const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

	await project.related('languages').createMany(['en', 'fr', 'es'].map((languageCode) => ({ languageCode })));
	await project.load('languages');

	const actor = await createUserWithGrants(
		['project.view', 'comment.create', 'comment.resolve', 'source_item.archive'],
		project,
	);
	const item = await sourceItems.createKey({ project, actor, data: { keyName: 'title', sourceText: 'Title' } });
	const path = '/projects/' + project.id + '/keys/' + item.id + '/discussions';
	const editor = '/projects/' + project.id + '/translations';

	return { project, actor, item, path, editor };
}

test.group('Discussion threads', () => {
	test('starts and replies to discussions, resolves and reopens them, and refreshes the editor', async ({
		client,
		assert,
	}) => {
		const { project, actor, item, path, editor } = await setup();
		const missingLanguage = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.header('accept', 'application/json')
			.json({ body: 'No language' });

		missingLanguage.assertStatus(422);

		const itemThread = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.json({ languageCode: 'en', body: 'Item context' });

		itemThread.assertStatus(200);
		assert.equal(itemThread.body().editorChange.row.cells.en.openThreadCount, 1);

		const started = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.json({ languageCode: 'fr', body: '  What is the context?  ' });

		started.assertStatus(200);

		const thread = started.body().discussion.threads[0];

		assert.equal(thread.comments[0].body, 'What is the context?');
		assert.isNull(started.body().discussion.translationId);
		assert.equal(started.body().editorChange.row.cells.fr.openThreadCount, 1);
		assert.equal(started.body().editorChange.row.cells.es.openThreadCount, 0);
		assert.isNull(await Translation.query().where('sourceItemId', item.id).where('languageCode', 'fr').first());

		const reply = await client
			.post(path + '/' + thread.id + '/replies')
			.loginAs(actor)
			.withCsrfToken()
			.json({ body: 'A heading.', parentCommentId: thread.comments[0].id });

		reply.assertStatus(200);
		assert.deepEqual(
			reply.body().discussion.threads[0].comments.map((comment: { body: string }) => comment.body),
			['What is the context?', 'A heading.'],
		);

		const anotherParent = itemThread.body().discussion.threads[0].comments[0].id;
		const invalidReply = await client
			.post(path + '/' + thread.id + '/replies')
			.loginAs(actor)
			.withCsrfToken()
			.json({ body: 'Wrong thread', parentCommentId: anotherParent });

		invalidReply.assertStatus(404);
		assert.equal(await projects.removeLanguage(project, 'fr'), 'discussions');

		const saved = await translations.update({ project, sourceItem: item, languageCode: 'fr', text: 'Titre', actor });
		const versions = await TranslationVersion.query().where('translationId', saved.id);
		const listed = await client.get(path).qs({ languageCode: 'fr' }).loginAs(actor);

		listed.assertStatus(200);
		assert.equal(listed.body().translationId, saved.id);

		const resolve = await client
			.post(path + '/' + thread.id + '/resolve')
			.loginAs(actor)
			.withCsrfToken()
			.json({});

		resolve.assertStatus(200);
		assert.equal(resolve.body().discussion.threads[0].status, 'resolved');
		assert.equal(resolve.body().editorChange.row.cells.fr.openThreadCount, 0);
		assert.lengthOf(resolve.body().discussion.threads[0].comments, 2);

		const closedReply = await client
			.post(path + '/' + thread.id + '/replies')
			.loginAs(actor)
			.withCsrfToken()
			.json({ body: 'Too late' });

		closedReply.assertStatus(409);

		const resolvedAgain = await client
			.post(path + '/' + thread.id + '/resolve')
			.loginAs(actor)
			.withCsrfToken()
			.json({});

		resolvedAgain.assertStatus(200);

		const itemThreadId = itemThread.body().discussion.threads[0].id;

		await client
			.post(path + '/' + itemThreadId + '/resolve')
			.loginAs(actor)
			.withCsrfToken()
			.json({});

		const filtered = await client.get(editor).loginAs(actor).qs({ discussion: 'open' }).withInertia();

		assert.equal(filtered.body().props.keys.total, 0);

		const any = await client.get(editor).loginAs(actor).qs({ discussion: 'any' }).withInertia();

		assert.equal(any.body().props.keys.total, 1);

		const reopened = await client
			.post(path + '/' + thread.id + '/reopen')
			.loginAs(actor)
			.withCsrfToken()
			.json({});

		reopened.assertStatus(200);
		assert.equal(reopened.body().editorChange.row.cells.fr.openThreadCount, 1);
		assert.isNull(reopened.body().discussion.threads[0].resolvedAt);
		assert.lengthOf(await TranslationVersion.query().where('translationId', saved.id), versions.length);

		await saved.refresh();

		assert.equal(saved.text, 'Titre');

		const events = await DomainEvent.query()
			.where('projectId', project.id)
			.where('eventType', 'like', 'comment.%')
			.orderBy('id');

		assert.deepEqual(
			events.map((event) => event.eventType),
			[
				'comment.created',
				'comment.created',
				'comment.created',
				'comment.resolved',
				'comment.resolved',
				'comment.reopened',
			],
		);
		assert.equal(events[1].metadata.threadId, thread.id);
		assert.equal(events[1].metadata.languageCode, 'fr');
	});

	test('preserves a discussion when a missing translation is supplied by import', async ({ client, assert }) => {
		const { project, actor, item, path } = await setup();
		const importer = await createUserWithGrants(['project.view', 'translation.import', 'translation.update'], project);
		const started = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.json({ languageCode: 'fr', body: 'Context for import' });

		started.assertStatus(200);

		const threadId = started.body().discussion.threads[0].id;
		const request: ImportRequest = {
			mode: 'upsert',
			uploads: [{ name: 'fr.json', bytes: Buffer.from('{"title":"Titre importé"}') }],
			mappings: [{ file: 'fr.json', language: 'fr', namespace: '' }],
		};
		const { token } = await imports.preview(project, importer, request);

		if (!token) {
			throw new Error('Expected an applicable import preview.');
		}

		await imports.apply({ project, actor: importer, request, token });

		const translation = await Translation.query()
			.where('sourceItemId', item.id)
			.where('languageCode', 'fr')
			.firstOrFail();
		const listed = await client.get(path).qs({ languageCode: 'fr' }).loginAs(actor);

		listed.assertStatus(200);
		assert.equal(listed.body().translationId, translation.id);
		assert.equal(listed.body().threads[0].id, threadId);
		assert.equal(listed.body().threads[0].comments[0].body, 'Context for import');
		assert.equal(translation.text, 'Titre importé');
	});

	test('rolls back a new thread when its domain event cannot be saved', async ({ client, assert, cleanup }) => {
		const { actor, item, path } = await setup();
		const failing = mock.method(DomainEventService.prototype, 'record', async () => {
			throw new Error('Simulated discussion event failure');
		});

		cleanup(() => failing.mock.restore());

		const response = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.header('accept', 'application/json')
			.json({ languageCode: 'en', body: 'Question' });

		response.assertStatus(500);
		assert.lengthOf(await DiscussionThread.query().where('sourceItemId', item.id), 0);
		assert.lengthOf(await Comment.query(), 0);
	});

	test('enforces access, language assignments, scope, and lifecycle', async ({ client, assert }) => {
		const { project, actor, item, path } = await setup();
		const viewer = await createUserWithGrants(['project.view'], project);
		const translator = await UserFactory.create();

		await grantRole({ user: translator, project, role: await builtInRole('translator'), languages: ['fr'] });

		const read = await client.get(path).qs({ languageCode: 'en' }).loginAs(viewer);

		read.assertStatus(200);
		assert.isFalse(read.body().canComment);

		const viewerWrite = await client
			.post(path)
			.loginAs(viewer)
			.withCsrfToken()
			.json({ languageCode: 'en', body: 'Forbidden' });

		viewerWrite.assertStatus(403);

		const unassignedWrite = await client
			.post(path)
			.loginAs(translator)
			.withCsrfToken()
			.json({ languageCode: 'es', body: 'Forbidden' });

		unassignedWrite.assertStatus(403);

		const disabledLanguage = await client
			.post(path)
			.loginAs(translator)
			.withCsrfToken()
			.json({ languageCode: 'de', body: 'Disabled language' });

		disabledLanguage.assertStatus(409);

		const emptyBody = await client
			.post(path)
			.loginAs(translator)
			.withCsrfToken()
			.header('accept', 'application/json')
			.json({ body: ' '.repeat(3) });

		emptyBody.assertStatus(422);

		const root = await client
			.post(path)
			.loginAs(translator)
			.withCsrfToken()
			.json({ languageCode: 'fr', body: 'Item question' });

		root.assertStatus(200);

		const started = await client
			.post(path)
			.loginAs(translator)
			.withCsrfToken()
			.json({ languageCode: 'fr', body: 'French question' });

		started.assertStatus(200);

		const thread = started.body().discussion.threads[0];
		const translatorResolve = await client
			.post(path + '/' + thread.id + '/resolve')
			.loginAs(translator)
			.withCsrfToken()
			.json({});

		translatorResolve.assertStatus(403);

		const other = await sourceItems.createKey({ project, actor, data: { keyName: 'other', sourceText: 'Other' } });
		const otherItemResolve = await client
			.post('/projects/' + project.id + '/keys/' + other.id + '/discussions/' + thread.id + '/resolve')
			.loginAs(actor)
			.withCsrfToken()
			.json({});

		otherItemResolve.assertStatus(404);

		const outsider = await UserFactory.create();
		const outsiderRead = await client.get(path).loginAs(outsider).withCsrfToken();

		outsiderRead.assertStatus(403);

		await sourceItems.archiveKey({ sourceItem: item, reason: 'Archived', actor });

		const archivedRead = await client.get(path).qs({ languageCode: 'en' }).loginAs(viewer).withCsrfToken();

		archivedRead.assertStatus(200);

		const archivedTranslator = await client
			.post(path)
			.loginAs(translator)
			.withCsrfToken()
			.json({ languageCode: 'fr', body: 'Archived' });

		archivedTranslator.assertStatus(403);

		const archivedActor = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.json({ languageCode: 'en', body: 'Archive context' });

		archivedActor.assertStatus(200);

		await sourceItems.restore({ sourceItem: item, actor, permissions: { canArchive: true, canTrash: false } });
		await sourceItems.trashKey(item, actor);

		const trashedWrite = await client
			.post(path)
			.loginAs(actor)
			.withCsrfToken()
			.json({ languageCode: 'en', body: 'Trashed' });

		trashedWrite.assertStatus(403);
		assert.lengthOf(await DiscussionThread.query().where('sourceItemId', item.id), 3);
		assert.lengthOf(
			await Comment.query().whereIn('threadId', DiscussionThread.query().where('sourceItemId', item.id).select('id')),
			3,
		);
	});
});
