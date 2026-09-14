import router from '@adonisjs/core/services/router';

import { middleware } from '#start/kernel';

const viewKeys = { permission: 'project.view', scope: 'project', redirectTo: 'projects.show' } as const;
const createKeyAcl = {
	permission: 'key.create',
	scope: 'project',
	redirectTo: 'projects.translations.index',
} as const;
const editKeyAcl = {
	permission: ['key.rename', 'source_item.update'],
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};
const archiveKeyAcl = {
	permission: 'source_item.archive',
	scope: 'project',
	redirectTo: 'projects.translations.index',
} as const;
const trashKeyAcl = {
	permission: 'source_item.delete',
	scope: 'project',
	redirectTo: 'projects.translations.index',
} as const;
const restoreKeyAcl = {
	permission: ['source_item.archive', 'source_item.delete'],
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};
const updateTranslationAcl = {
	permission: ['translation.update', 'source_item.update'],
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};

router
	.group(() => {
		router
			.group(() => {
				router
					.get('/:id/translations/:language/edit', [
						async () => import('./controllers/translations_controller.ts'),
						'edit',
					])
					.as('translations.edit')
					.use(middleware.acl(viewKeys));

				router
					.put('/:id/translations/:language', [
						async () => import('./controllers/translations_controller.ts'),
						'update',
					])
					.as('translations.update')
					.use(middleware.acl(updateTranslationAcl));

				router
					.get('/create', [async () => import('./controllers/keys_controller.ts'), 'create'])
					.as('create')
					.use(middleware.acl(createKeyAcl));

				router
					.post('/', [async () => import('./controllers/keys_controller.ts'), 'store'])
					.as('store')
					.use(middleware.acl(createKeyAcl));

				router
					.get('/:id', [async () => import('./controllers/keys_controller.ts'), 'show'])
					.as('show')
					.use(middleware.acl(viewKeys));

				router
					.get('/:id/edit', [async () => import('./controllers/keys_controller.ts'), 'edit'])
					.as('edit')
					.use(middleware.acl(viewKeys));

				router
					.put('/:id', [async () => import('./controllers/keys_controller.ts'), 'update'])
					.as('update')
					.use(middleware.acl(editKeyAcl));

				router
					.post('/:id/archive', [async () => import('./controllers/keys_controller.ts'), 'archive'])
					.as('archive')
					.use(middleware.acl(archiveKeyAcl));

				router
					.delete('/:id', [async () => import('./controllers/keys_controller.ts'), 'trash'])
					.as('trash')
					.use(middleware.acl(trashKeyAcl));

				router
					.post('/:id/restore', [async () => import('./controllers/keys_controller.ts'), 'restore'])
					.as('restore')
					.use(middleware.acl(restoreKeyAcl));
			})
			.prefix(':slug/keys')
			.as('keys');

		router
			.group(() => {
				router
					.get('/', [async () => import('./controllers/translations_controller.ts'), 'index'])
					.as('index')
					.use(middleware.acl(viewKeys));
			})
			.prefix(':slug/translations')
			.as('translations');
	})
	.prefix('projects')
	.use(middleware.auth())
	.as('projects');
