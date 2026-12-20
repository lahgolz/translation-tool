import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { projectForRequest } from '#permissions/middleware/project_scope';

import { editorLocation } from '../lib/editor_location.ts';
import { DiscussionService } from '../services/discussion_service.ts';
import { TranslationEditor } from '../services/translation_editor.ts';
import { createDiscussionValidator, discussionScopeValidator, replyValidator } from '../validators/discussions.ts';

@inject()
export default class DiscussionsController {
	constructor(
		private discussions: DiscussionService,
		private editor: TranslationEditor,
	) {}

	async index(context: HttpContext) {
		const project = await projectForRequest(context);
		const { languageCode } = await discussionScopeValidator.validate(context.request.qs());

		return this.discussions.list({
			project,
			itemId: context.params.id,
			actor: context.auth.getUserOrFail(),
			languageCode,
		});
	}

	async store(context: HttpContext) {
		const { body, languageCode } = await context.request.validateUsing(createDiscussionValidator);

		return this.write(context, { kind: 'create', body, languageCode });
	}

	async reply(context: HttpContext) {
		const data = await context.request.validateUsing(replyValidator);

		return this.write(context, { kind: 'reply', threadId: context.params.threadId, ...data });
	}

	async resolve(context: HttpContext) {
		return this.write(context, { kind: 'resolve', threadId: context.params.threadId });
	}

	async reopen(context: HttpContext) {
		return this.write(context, { kind: 'reopen', threadId: context.params.threadId });
	}

	private async write(context: HttpContext, write: Parameters<DiscussionService['write']>[1]) {
		const project = await projectForRequest(context);
		const actor = context.auth.getUserOrFail();
		const location = await editorLocation(project, context.request);
		const { itemId, languageCode } = await this.discussions.write({ project, itemId: context.params.id, actor }, write);
		const [discussion, editorChange] = await Promise.all([
			this.discussions.list({ project, itemId, actor, languageCode }),
			this.editor.changedKey({ project, user: actor, location, id: itemId }),
		]);

		return { discussion, editorChange };
	}
}
