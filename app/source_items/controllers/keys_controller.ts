import type { HttpContext } from '@adonisjs/core/http';
import database from '@adonisjs/lucid/services/db';

import permissionResolver from '#memberships/services/permission_resolver';
import Project from '#projects/models/project';
import ProjectTransformer from '#projects/transformers/project_transformer';

import SourceItem from '../models/source_item.ts';
import sourceItemService from '../services/source_item_service.ts';
import KeyTransformer from '../transformers/key_transformer.ts';
import { archiveKeyValidator, createKeyValidator, updateKeyValidator } from '../validators/keys.ts';

function parseTags(input?: string | null): string[] {
	if (!input) return [];

	return input
		.split(',')
		.map((tag) => tag.trim())
		.filter(Boolean);
}

export default class KeysController {
	async create({ params, inertia }: HttpContext) {
		const project = await this.resolveProject(params.slug);

		return inertia.modal(
			'projects/keys/create',
			{ project: ProjectTransformer.transform(project) },
			{ route: 'projects.translations.index', params: { slug: project.slug } },
		);
	}

	async store({ params, request, auth, response, session }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).firstOrFail();
		const user = auth.getUserOrFail();

		const data = await request.validateUsing(createKeyValidator, { meta: { projectId: project.id } });

		let sourceItem: SourceItem;

		try {
			sourceItem = await sourceItemService.createKey(
				project,
				{
					keyName: data.keyName,
					namespace: data.namespace ?? undefined,
					sourceText: data.sourceText,
					description: data.description,
					tags: parseTags(data.tags),
					characterLimit: data.characterLimit,
				},
				user,
			);
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not create key');

			return response.redirect().back();
		}

		session.flash('success', 'Key created');

		return response.redirect().toRoute('projects.keys.show', { slug: project.slug, id: sourceItem.id });
	}

	async show({ params, auth, inertia, breadcrumbs }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const user = auth.getUserOrFail();

		const item = await this.findKey(project, params.id);

		breadcrumbs.add(project.name, `/projects/${project.slug}`);
		breadcrumbs.add('Translations', `/projects/${project.slug}/translations`);
		breadcrumbs.add(item.keyMetadata.keyName, `/projects/${project.slug}/keys/${item.id}`);

		const [canRename, canEditMetadata, canArchive, canTrash] = await Promise.all([
			permissionResolver.can(user, 'key.rename', project),
			permissionResolver.can(user, 'source_item.update', project),
			permissionResolver.can(user, 'source_item.archive', project),
			permissionResolver.can(user, 'source_item.delete', project),
		]);

		return inertia.render('projects/keys/show', {
			project: ProjectTransformer.transform(project),
			keyItem: KeyTransformer.transform(item),
			readOnly: item.lifecycleState !== 'active',
			breadcrumbs: breadcrumbs.get(),
			canRename,
			canEditMetadata,
			canArchive,
			canTrash,
			canRestore: canArchive || canTrash,
		});
	}

	async edit({ params, request, auth, inertia }: HttpContext) {
		const project = await this.resolveProject(params.slug);
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);

		const [canRename, canEditMetadata] = await Promise.all([
			permissionResolver.can(user, 'key.rename', project),
			permissionResolver.can(user, 'source_item.update', project),
		]);

		const languages = request.qs().languages;

		return inertia.modal(
			'projects/keys/edit',
			{
				project: ProjectTransformer.transform(project),
				keyItem: KeyTransformer.transform(item),
				readOnly: item.lifecycleState !== 'active',
				canRename,
				canEditMetadata,
			},
			{
				route: 'projects.translations.index',
				params: { slug: project.slug },
				...(languages ? { qs: { languages } } : {}),
			},
		);
	}

	async update({ params, request, auth, response, session }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).firstOrFail();
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);

		if (item.lifecycleState !== 'active') {
			session.flash('error', 'Only active keys can be updated.');

			return response.redirect().back();
		}

		const [canRename, canEditMetadata] = await Promise.all([
			permissionResolver.can(user, 'key.rename', project),
			permissionResolver.can(user, 'source_item.update', project),
		]);

		const data = await request.validateUsing(updateKeyValidator, {
			meta: { projectId: project.id, ignoreSourceItemId: item.id },
		});

		const keyMetadata = item.keyMetadata;
		const currentSourceText = item.translations[0].text;
		const namespace = data.namespace ?? '';
		const tags = parseTags(data.tags);
		const description = data.description?.trim() ?? null;

		try {
			await database.transaction(async (databaseTransaction) => {
				if (canRename && data.keyName !== keyMetadata.keyName) {
					await sourceItemService.renameKey(item, data.keyName, user, databaseTransaction);
				}

				const metadataChanged =
					namespace !== keyMetadata.namespace ||
					description !== keyMetadata.description ||
					JSON.stringify(tags) !== JSON.stringify(keyMetadata.tags) ||
					(data.characterLimit ?? null) !== keyMetadata.characterLimit;

				if (canEditMetadata && metadataChanged) {
					await sourceItemService.updateMetadata(
						item,
						{
							namespace,
							description,
							tags,
							characterLimit: data.characterLimit ?? null,
						},
						user,
						databaseTransaction,
					);
				}

				if (canEditMetadata && data.sourceText !== undefined && data.sourceText !== currentSourceText) {
					await sourceItemService.updateSourceText(
						project,
						item,
						data.sourceText,
						user,
						{ minorChange: data.minorChange ?? false },
						databaseTransaction,
					);
				}
			});
		} catch (error) {
			session.flash('error', error instanceof Error ? error.message : 'Could not update key');

			return response.redirect().back();
		}

		session.flash('success', 'Key updated');

		return response.redirect().toRoute('projects.keys.show', { slug: project.slug, id: item.id });
	}

	async archive({ params, request, auth, response, session }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).firstOrFail();
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);

		const { reason } = await request.validateUsing(archiveKeyValidator);

		await sourceItemService.archiveKey(item, reason, user);

		session.flash('success', 'Key archived');

		return response.redirect().back();
	}

	async trash({ params, auth, response, session }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).firstOrFail();
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);

		await sourceItemService.trashKey(item, user);

		session.flash('success', 'Key moved to trash');

		return response.redirect().back();
	}

	async restore({ params, auth, response, session }: HttpContext) {
		const project = await Project.query().where('slug', params.slug).firstOrFail();
		const user = auth.getUserOrFail();
		const item = await this.findKey(project, params.id);

		await sourceItemService.restore(item, user);

		session.flash('success', 'Key restored');

		return response.redirect().back();
	}

	private async resolveProject(slug: string) {
		return Project.query().where('slug', slug).preload('languages').firstOrFail();
	}

	private async findKey(project: Project, id: string | number) {
		return SourceItem.query()
			.where('projectId', project.id)
			.andWhere('id', id)
			.andWhere('type', 'key')
			.preload('keyMetadata')
			.preload('translations', (query) => query.where('languageCode', project.defaultLanguage))
			.firstOrFail();
	}
}
