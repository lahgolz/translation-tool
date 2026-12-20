import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import { test } from '@japa/runner';

import DomainEvent from '#common/models/domain_event';
import { ProjectFactory } from '#database/factories/project_factory';
import { createUserWithGrants } from '#test-helpers/grants';

import DiscussionThread from '../../models/discussion_thread.ts';
import { DiscussionService } from '../../services/discussion_service.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const discussions = await app.container.make(DiscussionService);
const sourceItems = await app.container.make(SourceItemService);

test.group('Concurrent discussions', () => {
	test('serializes competing resolution requests and records one event', async ({ assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').create({ languageCode: 'en' });

		const actor = await createUserWithGrants(['project.view', 'comment.create', 'comment.resolve'], project);
		const item = await sourceItems.createKey({ project, actor, data: { keyName: 'title', sourceText: 'Title' } });
		const context = { project, actor, itemId: item.id };

		await discussions.write(context, { kind: 'create', languageCode: null, body: 'Question' });

		const thread = await DiscussionThread.query().where('sourceItemId', item.id).firstOrFail();

		await Promise.all([
			discussions.write(context, { kind: 'resolve', threadId: thread.id }),
			discussions.write(context, { kind: 'resolve', threadId: thread.id }),
		]);
		await thread.refresh();

		assert.equal(thread.status, 'resolved');
		assert.lengthOf(await DomainEvent.query().where('projectId', project.id).where('eventType', 'comment.resolved'), 1);
	}).skip(database.connection().dialect.name !== 'postgres', 'Requires independent PostgreSQL row locks');
});
