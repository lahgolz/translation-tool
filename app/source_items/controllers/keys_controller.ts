import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { ValidationError } from '@vinejs/vine';

import { ProjectQuery } from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { KeyIdentityConflict, SourceItemService } from '../services/source_item_service.ts';
import { canEditSourceItem } from '../source_item_lifecycle.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import { archiveKeyValidator, createKeyValidator, updateKeyValidator } from '../validators/keys.ts';
import { indexTranslationsValidator } from '../validators/translations.ts';

@inject()
export default class KeysController {
	constructor(
		private projectQuery: ProjectQuery,
		private sourceItemService: SourceItemService,
		private keyPolicy: KeyPolicy,
		private sourceItemQuery: SourceItemQuery,
	) {}

	async create({ params, inertia }: HttpContext) {
		const project = await this.projectQuery.findBySlug(params.slug);

		return inertia.modal(
			'projects/keys/create',
			{ project: ProjectTransformer.transform(project) },
			{ route: 'projects.translations.index', params: { slug: project.slug } },
		);
	}

	async store({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const data = await request.validateUsing(createKeyValidator);

		try {
			await this.sourceItemService.createKey(project, data, user);

			session.flash('success', 'Key created');

			return response.redirect().toRoute('projects.translations.index', { slug: project.slug });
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
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const permissions = await this.keyPolicy.permissions(user, project);
		const filters = await request.validateUsing(indexTranslationsValidator);

		return inertia.modal(
			'projects/keys/edit',
			{
				project: ProjectTransformer.transform(project),
				keyItem: KeyTransformer.transform(item),
				filters,
				readOnly: !canEditSourceItem(item.lifecycleState),
				canRename: permissions.canRename,
				canEditMetadata: permissions.canEditMetadata,
			},
			{
				route: 'projects.translations.index',
				params: { slug: project.slug },
				qs: filters,
			},
		);
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const permissions = await this.keyPolicy.permissions(user, project);
		const data = await request.validateUsing(updateKeyValidator, {
			meta: { canRename: permissions.canRename },
		});

		try {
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

		session.flash('success', 'Key updated');

		return response.redirect().toRoute('projects.translations.index', { slug: project.slug });
	}

	async archive({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const { reason } = await request.validateUsing(archiveKeyValidator);

		await this.sourceItemService.archiveKey(item, reason, user);

		session.flash('success', 'Key archived');

		return response.redirect().back();
	}

	async trash({ params, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const item = await this.sourceItemQuery.findKey(project, params.id);

		await this.sourceItemService.trashKey(item, user);

		session.flash('success', 'Key moved to trash');

		return response.redirect().back();
	}

	async restore({ params, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const item = await this.sourceItemQuery.findKey(project, params.id);

		const permissions = await this.keyPolicy.permissions(user, project);

		await this.sourceItemService.restore(item, user, permissions);

		session.flash('success', 'Key restored');

		return response.redirect().back();
	}
}
