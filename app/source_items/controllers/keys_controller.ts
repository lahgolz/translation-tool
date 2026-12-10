import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { ValidationError } from '@vinejs/vine';

import { ProjectQuery } from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { editorLocation, editorSaved } from '../editor_location.ts';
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
		private projectQuery: ProjectQuery,
		private sourceItemService: SourceItemService,
		private keyPolicy: KeyPolicy,
		private sourceItemQuery: SourceItemQuery,
		private editor: TranslationEditor,
	) {}

	async create({ params, request, inertia }: HttpContext) {
		const project = await this.projectQuery.findById(params.projectId);
		const location = await editorLocation(project, request, this.sourceItemQuery);

		return inertia
			.modal(
				'projects/keys/create',
				{ project: ProjectTransformer.transform(project), filters: location.filters },
				location.backdrop,
			)
			.forceBase();
	}

	async store({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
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

			session.flash('error', error instanceof Error ? error.message : 'Could not create key');

			return response.redirect().back();
		}
	}

	async edit({ params, request, auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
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

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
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

			session.flash('error', error instanceof Error ? error.message : 'Could not update key');

			return response.redirect().back();
		}

		return editorSaved({ response, session }, location, item.id, 'Key updated');
	}

	async archive({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);
		const { reason } = await request.validateUsing(archiveKeyValidator);

		await this.sourceItemService.archiveKey(item, reason, user);

		return editorSaved({ response, session }, location, item.id, 'Key archived');
	}

	async trash({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);

		await this.sourceItemService.trashKey(item, user);

		return editorSaved({ response, session }, location, item.id, 'Key moved to trash');
	}

	async restore({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findById(params.projectId);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const location = await editorLocation(project, request, this.sourceItemQuery);

		const permissions = await this.keyPolicy.permissions(user, project);

		await this.sourceItemService.restore(item, user, permissions);

		return editorSaved({ response, session }, location, item.id, 'Key restored');
	}
}
