import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { ValidationError } from '@vinejs/vine';

import { projectForRequest } from '#permissions/middleware/project_scope';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { editorLocation, editorSaved } from '../editor_location.ts';
import { EditorRejection } from '../editor_rejection.ts';
import { assertEditorSource } from '../editor_source.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { KeyIdentityConflict, SourceItemService } from '../services/source_item_service.ts';
import { TranslationEditor } from '../services/translation_editor.ts';
import { canEditSourceItem } from '../source_item_lifecycle.ts';
import { archiveKeyValidator, createKeyValidator, updateKeyValidator } from '../validators/keys.ts';
import { editorSourceValidator } from '../validators/translations.ts';

@inject()
export default class KeysController {
	constructor(
		private sourceItemService: SourceItemService,
		private keyPolicy: KeyPolicy,
		private sourceItemQuery: SourceItemQuery,
		private editor: TranslationEditor,
	) {}

	async create(context: HttpContext) {
		const { request, inertia } = context;
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request, this.sourceItemQuery);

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
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const data = await request.validateUsing(createKeyValidator);

		try {
			const { expectedDefaultLanguage } = await request.validateUsing(editorSourceValidator);

			assertEditorSource(project.defaultLanguage, expectedDefaultLanguage);

			const item = await this.sourceItemService.createKey(project, data, user);
			const message = location.state === 'active' ? 'Key created' : 'Key created in Active';

			return editorSaved({ response, session }, location, item.id, message);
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
		const location = await editorLocation(project, request, this.sourceItemQuery);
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
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const permissions = await this.keyPolicy.permissions(user, project);
		const data = await request.validateUsing(updateKeyValidator, {
			meta: { canRename: permissions.canRename },
		});

		try {
			if (data.sourceText !== undefined) {
				const { expectedDefaultLanguage } = await request.validateUsing(editorSourceValidator);

				assertEditorSource(project.defaultLanguage, expectedDefaultLanguage);
			}

			await this.sourceItemService.updateKey(project, item, data, user, permissions);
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

		return editorSaved({ response, session }, location, item.id, 'Key updated');
	}

	async archive(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const { reason } = await request.validateUsing(archiveKeyValidator);

		await this.sourceItemService.archiveKey(item, reason, user);

		return editorSaved({ response, session }, location, item.id, 'Key archived');
	}

	async trash(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);

		await this.sourceItemService.trashKey(item, user);

		return editorSaved({ response, session }, location, item.id, 'Key moved to trash');
	}

	async restore(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const user = auth.getUserOrFail();
		const project = await projectForRequest(context);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);

		const permissions = await this.keyPolicy.permissions(user, project);

		await this.sourceItemService.restore(item, user, permissions);

		return editorSaved({ response, session }, location, item.id, 'Key restored');
	}
}
