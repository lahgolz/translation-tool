import { inject } from '@adonisjs/core';
import { Exception } from '@adonisjs/core/exceptions';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import { DomainEventService } from '#common/services/domain_event_service';
import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import type Project from '#projects/models/project';
import type User from '#users/models/user';

import { withProjectWrite } from '../lib/project_write.ts';
import Comment from '../models/comment.ts';
import DiscussionThread from '../models/discussion_thread.ts';
import SourceItem from '../models/source_item.ts';
import Translation from '../models/translation.ts';
import { discussionActions } from '../policies/discussion_policy.ts';

const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;

type WriteContext = { actor: User; project: Project; transaction: TransactionClientContract };
type DiscussionContext = { project: Project; itemId: number | string; actor: User };
type DiscussionWrite =
	| { kind: 'create'; languageCode: string | null; body: string }
	| { kind: 'reply'; threadId: number | string; body: string; parentCommentId?: number }
	| { kind: 'resolve' | 'reopen'; threadId: number | string };

function author(user: User | null) {
	return user ? { id: user.id, name: user.name } : null;
}

function threadView(thread: DiscussionThread) {
	return {
		id: thread.id,
		languageCode: thread.languageCode,
		status: thread.status,
		resolvedAt: thread.resolvedAt?.toISO() ?? null,
		resolver: author(thread.resolver),
		comments: thread.comments.map((comment) => ({
			id: comment.id,
			parentCommentId: comment.parentCommentId,
			body: comment.body,
			author: author(comment.author),
			createdAt: comment.createdAt.toISO(),
		})),
	};
}

@inject()
export class DiscussionService {
	constructor(
		private permissions: PermissionResolver,
		private events: DomainEventService,
	) {}

	async list({ project, itemId, actor, languageCode }: DiscussionContext & { languageCode: string | null }) {
		const [item, access] = await Promise.all([
			SourceItem.query().where('projectId', project.id).where('id', itemId).firstOrFail(),
			this.permissions.forScope(actor, project),
		]);

		if (!access.can(PERMISSION.ViewProject)) {
			throw new Exception('Forbidden', { status: HTTP_FORBIDDEN });
		}

		this.assertLanguage(project, languageCode);

		const scopedThreads = DiscussionThread.query().where('sourceItemId', item.id);

		if (languageCode === null) {
			scopedThreads.whereNull('languageCode');
		} else {
			scopedThreads.where('languageCode', languageCode);
		}

		const [threads, translation] = await Promise.all([
			scopedThreads
				.preload('resolver')
				.preload('comments', (query) => query.orderBy('id').preload('author'))
				.orderBy('id', 'desc'),
			languageCode === null
				? null
				: Translation.query().where('sourceItemId', item.id).where('languageCode', languageCode).first(),
		]);

		return {
			languageCode,
			translationId: translation?.id ?? null,
			...discussionActions(access, item.lifecycleState, languageCode),
			threads: threads.map((thread) => threadView(thread)),
		};
	}

	async write({ project, itemId, actor }: DiscussionContext, write: DiscussionWrite) {
		return withProjectWrite(project.id, async ({ project: locked, transaction }) => {
			const item = await SourceItem.query({ client: transaction })
				.where('projectId', locked.id)
				.where('id', itemId)
				.firstOrFail();
			const thread =
				write.kind === 'create'
					? new DiscussionThread()
							.merge({
								sourceItemId: item.id,
								languageCode: write.languageCode,
								status: 'open',
								createdBy: actor.id,
								resolvedBy: null,
								resolvedAt: null,
							})
							.useTransaction(transaction)
					: await DiscussionThread.query({ client: transaction })
							.where('sourceItemId', item.id)
							.where('id', write.threadId)
							.firstOrFail();
			const { languageCode } = thread;
			const context = { actor, project: locked, transaction };

			this.assertLanguage(locked, languageCode);

			const access = await this.permissions.forScope(actor, locked, transaction);
			const actions = discussionActions(access, item.lifecycleState, languageCode);
			const canWrite = write.kind === 'create' || write.kind === 'reply' ? actions.canComment : actions.canResolve;

			if (!canWrite) {
				throw new Exception('You do not have permission to change this discussion.', { status: HTTP_FORBIDDEN });
			}

			if (write.kind === 'create') {
				await thread.save();
				await this.addComment(thread, { body: write.body, parentCommentId: null }, context);
			} else if (write.kind === 'reply') {
				if (thread.status !== 'open') {
					throw new Exception('Reopen this discussion before replying.', { status: HTTP_CONFLICT });
				}

				const parentQuery = Comment.query({ client: transaction }).where('threadId', thread.id);

				if (write.parentCommentId !== undefined) {
					parentQuery.where('id', write.parentCommentId);
				}

				const parent = await parentQuery.orderBy('id').firstOrFail();

				await this.addComment(thread, { body: write.body, parentCommentId: parent.id }, context);
			} else {
				await this.changeStatus(thread, write.kind, context);
			}

			return { itemId: item.id, languageCode };
		});
	}

	private assertLanguage(project: Project, languageCode: string | null) {
		if (languageCode !== null && project.languages.every((language) => language.languageCode !== languageCode)) {
			throw new Exception('This language is no longer enabled for this project.', { status: HTTP_CONFLICT });
		}
	}

	private async addComment(
		thread: DiscussionThread,
		{ body, parentCommentId }: { body: string; parentCommentId: number | null },
		{ actor, project, transaction }: WriteContext,
	) {
		const comment = await Comment.create(
			{ threadId: thread.id, body, parentCommentId, createdBy: actor.id },
			{ client: transaction },
		);

		await this.events.record(
			{
				projectId: project.id,
				actorId: actor.id,
				eventType: 'comment.created',
				entityType: 'comment',
				entityId: comment.id,
				summary: parentCommentId === null ? 'Discussion started' : 'Discussion reply added',
				metadata: {
					sourceItemId: thread.sourceItemId,
					threadId: thread.id,
					languageCode: thread.languageCode,
					parentCommentId,
				},
			},
			transaction,
		);
	}

	private async changeStatus(
		thread: DiscussionThread,
		action: 'resolve' | 'reopen',
		{ actor, project, transaction }: WriteContext,
	) {
		const status = action === 'resolve' ? 'resolved' : 'open';

		if (thread.status === status) {
			return;
		}

		await thread
			.merge({
				status,
				resolvedBy: status === 'resolved' ? actor.id : null,
				resolvedAt: status === 'resolved' ? DateTime.now() : null,
			})
			.save();
		await this.events.record(
			{
				projectId: project.id,
				actorId: actor.id,
				eventType: status === 'resolved' ? 'comment.resolved' : 'comment.reopened',
				entityType: 'discussion_thread',
				entityId: thread.id,
				summary: status === 'resolved' ? 'Discussion resolved' : 'Discussion reopened',
				metadata: { sourceItemId: thread.sourceItemId, threadId: thread.id, languageCode: thread.languageCode },
			},
			transaction,
		);
	}
}

export type DiscussionPanelData = Awaited<ReturnType<DiscussionService['list']>>;
