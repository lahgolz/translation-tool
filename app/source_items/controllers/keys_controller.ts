import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import ProjectQuery from '#projects/queries/project_query';
import ProjectTransformer from '#projects/transformers/project_transformer';

import ArchiveKeyAction from '../actions/archive_key_action.ts';
import CreateKeyAction from '../actions/create_key_action.ts';
import RestoreKeyAction from '../actions/restore_key_action.ts';
import TrashKeyAction from '../actions/trash_key_action.ts';
import UpdateKeyAction from '../actions/update_key_action.ts';
import KeyPolicy from '../policies/key_policy.ts';
import SourceItemQuery from '../queries/source_item_query.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import { archiveKeyValidator, createKeyValidator, updateKeyValidator } from '../validators/keys.ts';

@inject()
export default class KeysController {
	constructor(
		private projectQuery: ProjectQuery,
		private archiveKeyAction: ArchiveKeyAction,
		private createKeyAction: CreateKeyAction,
		private restoreKeyAction: RestoreKeyAction,
		private trashKeyAction: TrashKeyAction,
		private updateKeyAction: UpdateKeyAction,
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
		const data = await request.validateUsing(createKeyValidator, { meta: { projectId: project.id } });

		try {
			const sourceItem = await this.createKeyAction.handle(project, data, user);

			session.flash('success', 'Key created');

			return response.redirect().toRoute('projects.keys.show', { slug: project.slug, id: sourceItem.id });
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not create key');

			return response.redirect().back();
		}
	}

	async show({ params, auth, inertia, breadcrumbs }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const permissions = await this.keyPolicy.permissions(user, project);

		breadcrumbs.add(project.name, `/projects/${project.slug}`);
		breadcrumbs.add('Translations', `/projects/${project.slug}/translations`);
		breadcrumbs.add(item.keyMetadata.keyName, `/projects/${project.slug}/keys/${item.id}`);

		return inertia.render('projects/keys/show', {
			project: ProjectTransformer.transform(project),
			keyItem: KeyTransformer.transform(item),
			readOnly: item.lifecycleState !== 'active',
			breadcrumbs: breadcrumbs.get(),
			...permissions,
		});
	}

	async edit({ params, request, auth, inertia }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const permissions = await this.keyPolicy.permissions(user, project);
		const languages = request.qs().languages;

		return inertia.modal(
			'projects/keys/edit',
			{
				project: ProjectTransformer.transform(project),
				keyItem: KeyTransformer.transform(item),
				readOnly: item.lifecycleState !== 'active',
				canRename: permissions.canRename,
				canEditMetadata: permissions.canEditMetadata,
			},
			{
				route: 'projects.translations.index',
				params: { slug: project.slug },
				...(languages ? { qs: { languages } } : {}),
			},
		);
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const permissions = await this.keyPolicy.permissions(user, project);
		const data = await request.validateUsing(updateKeyValidator, {
			meta: { projectId: project.id, ignoreSourceItemId: item.id },
		});

		try {
			await this.updateKeyAction.handle(project, item, data, user, permissions);
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not update key');

			return response.redirect().back();
		}

		session.flash('success', 'Key updated');

		return response.redirect().toRoute('projects.keys.show', { slug: project.slug, id: item.id });
	}

	async archive({ params, request, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const item = await this.sourceItemQuery.findKey(project, params.id);
		const { reason } = await request.validateUsing(archiveKeyValidator);

		await this.archiveKeyAction.handle(item, reason, user);

		session.flash('success', 'Key archived');

		return response.redirect().back();
	}

	async trash({ params, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const item = await this.sourceItemQuery.findKey(project, params.id);

		await this.trashKeyAction.handle(item, user);

		session.flash('success', 'Key moved to trash');

		return response.redirect().back();
	}

	async restore({ params, auth, response, session }: HttpContext) {
		const user = auth.getUserOrFail();
		const project = await this.projectQuery.findBySlug(params.slug, false);
		const item = await this.sourceItemQuery.findKey(project, params.id);

		await this.restoreKeyAction.handle(item, user);

		session.flash('success', 'Key restored');

		return response.redirect().back();
	}
}
