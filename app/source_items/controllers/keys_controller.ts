import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { ValidationError } from '@vinejs/vine';

import { projectForRequest } from '#permissions/middleware/project_scope';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { editorLocation, editorSaved } from '../lib/editor_location.ts';
import { EditorRejection } from '../lib/editor_rejection.ts';
import { assertEditorSource, requireEditorVersion } from '../lib/editor_source.ts';
import { canEditSourceItem } from '../lib/source_item_lifecycle.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { EditorWrites } from '../services/editor_writes.ts';
import { KeyIdentityConflict, SourceItemService } from '../services/source_item_service.ts';
import { TranslationEditor } from '../services/translation_editor.ts';
import { archiveKeyValidator, createKeyValidator, updateKeyValidator } from '../validators/keys.ts';
import { editorSourceValidator, editorVersionValidator } from '../validators/translations.ts';

@inject()
export default class KeysController {
	// oxlint-disable-next-line max-params
	constructor(
		private sourceItemService: SourceItemService,
		private keyPolicy: KeyPolicy,
		private sourceItemQuery: SourceItemQuery,
		private editor: TranslationEditor,
		private writes: EditorWrites,
	) {}

	async create(context: HttpContext) {
		const { request, inertia } = context;
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);

		return inertia
			.modal(
				'projects/keys/create',
				{ project: ProjectTransformer.transform(project), filters: location.filters },
				location.backdrop,
			)
			.forceBase();
	}

	async store(context: HttpContext) {
		const { request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);
		const data = await request.validateUsing(createKeyValidator);

		try {
			const { expectedDefaultLanguage } = await request.validateUsing(editorSourceValidator);

			assertEditorSource(project.defaultLanguage, expectedDefaultLanguage);

			const item = await this.sourceItemService.createKey({ project, data, actor: user });
			const message = location.state === 'active' ? 'Key created' : 'Key created in Active';

			return editorSaved({ response, session, location, id: item.id, message });
		} catch (error) {
			if (error instanceof KeyIdentityConflict) {
				throw new ValidationError([
					{ field: 'keyName', message: 'A key with this name already exists in this namespace.', rule: 'unique' },
				]);
			}

			if (!(error instanceof EditorRejection)) {
				throw error;
			}

			session.flash('error', error.message);

			return response.redirect().back();
		}
	}

	async edit(context: HttpContext) {
		const { params, request, auth, inertia } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);
		const [{ item, keyItem }, permissions] = await Promise.all([
			this.editor.key(project, params.id),
			this.keyPolicy.permissions(user, project),
		]);
		const canEdit = canEditSourceItem(item.lifecycleState);

		return inertia
			.modal(
				'projects/keys/edit',
				{
					project: ProjectTransformer.transform(project),
					keyItem,
					filters: location.filters,
					showComments: request.qs().comments === '1',
					readOnly: !canEdit,
					canRename: canEdit && permissions.canRename,
					canEditMetadata: canEdit && permissions.canEditMetadata,
				},
				location.backdrop,
			)
			.forceBase();
	}

	async update(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request);
		const permissions = await this.keyPolicy.permissions(user, project);
		const data = await request.validateUsing(updateKeyValidator);

		try {
			if (permissions.canEditMetadata && data.sourceText !== undefined) {
				const version = requireEditorVersion(
					project.defaultLanguage,
					await request.validateUsing(editorVersionValidator),
				);

				await this.writes.submit({
					project,
					itemId: item.id,
					language: project.defaultLanguage,
					actor: user,
					version,
					write: { kind: 'key', data },
				});
			} else {
				await this.sourceItemService.updateKey({ project, sourceItem: item, data, actor: user, permissions });
			}
		} catch (error) {
			if (error instanceof KeyIdentityConflict) {
				throw new ValidationError([
					{ field: 'keyName', message: 'A key with this name already exists in this namespace.', rule: 'unique' },
				]);
			}

			if (!(error instanceof EditorRejection)) {
				throw error;
			}

			session.flash('error', error.message);

			return response.redirect().back();
		}

		return editorSaved({ response, session, location, id: item.id, message: 'Key updated' });
	}

	async archive(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request);
		const { reason } = await request.validateUsing(archiveKeyValidator);

		await this.sourceItemService.archiveKey({ sourceItem: item, reason, actor: user });

		return editorSaved({ response, session, location, id: item.id, message: 'Key archived' });
	}

	async trash(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request);

		await this.sourceItemService.trashKey(item, user);

		return editorSaved({ response, session, location, id: item.id, message: 'Key moved to trash' });
	}

	async restore(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request);

		const permissions = await this.keyPolicy.permissions(user, project);

		await this.sourceItemService.restore({ sourceItem: item, actor: user, permissions });

		return editorSaved({ response, session, location, id: item.id, message: 'Key restored' });
	}
}
