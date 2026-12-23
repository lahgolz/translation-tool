import router from '@adonisjs/core/services/router';
const TranslationHistoryController = async () => import('./controllers/translation_history_controller.ts');

import { controllers } from '#generated/controllers';
import { PERMISSION } from '#permissions/lib/catalogue';
import { middleware } from '#start/kernel';

const viewKeys = { permission: PERMISSION.ViewProject, scope: 'project', redirectTo: 'projects.show' } as const;
const createKeyAcl = {
	permission: PERMISSION.CreateKey,
	scope: 'project',
	redirectTo: 'projects.translations.index',
} as const;
const editKeyAcl = {
	permission: [PERMISSION.RenameKey, PERMISSION.UpdateSourceItem],
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};
const archiveKeyAcl = {
	permission: PERMISSION.ArchiveSourceItem,
	scope: 'project',
	redirectTo: 'projects.translations.index',
} as const;
const trashKeyAcl = {
	permission: PERMISSION.DeleteSourceItem,
	scope: 'project',
	redirectTo: 'projects.translations.index',
} as const;
const restoreKeyAcl = {
	permission: [PERMISSION.ArchiveSourceItem, PERMISSION.DeleteSourceItem],
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};
const updateTranslationAcl = {
	permission: [PERMISSION.UpdateTranslation, PERMISSION.UpdateSourceItem],
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};
const reviewTranslationAcl = {
	permission: PERMISSION.ReviewTranslation,
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};
const approveTranslationAcl = {
	permission: PERMISSION.ApproveTranslation,
	scope: 'project' as const,
	redirectTo: 'projects.translations.index',
};

router
	.group(() => {
		router
			.group(() => {
				router.get('/', [controllers.sourceItems.Exports, 'create']).as('create');
				router.post('/', [controllers.sourceItems.Exports, 'store']).as('store');
			})
			.prefix(':projectId/export')
			.as('export')
			.use(middleware.acl({ permission: PERMISSION.ViewProject, scope: 'project' }))
			.use(middleware.acl({ permission: PERMISSION.ExportTranslations, scope: 'project' }));

		router
			.group(() => {
				router.get('/', [controllers.sourceItems.Imports, 'create']).as('create');
				router.post('/preview', [controllers.sourceItems.Imports, 'preview']).as('preview');
				router.post('/', [controllers.sourceItems.Imports, 'store']).as('store');
			})
			.prefix(':projectId/import')
			.as('import')
			.use(middleware.acl({ permission: PERMISSION.ViewProject, scope: 'project' }))
			.use(middleware.acl({ permission: PERMISSION.ImportTranslations, scope: 'project' }));

		router
			.group(() => {
				router
					.get('/:id/translations/:language/edit', [controllers.sourceItems.Translations, 'edit'])
					.as('translations.edit')
					.use(middleware.acl(viewKeys));

				router
					.get('/:id/translations/:language/history', [TranslationHistoryController, 'index'])
					.as('translations.history')
					.use(middleware.acl(viewKeys));

				router
					.post('/:id/translations/:language/history/:versionId/restore', [TranslationHistoryController, 'restore'])
					.as('translations.restore')
					.use(middleware.acl(updateTranslationAcl));

				router
					.post('/:id/translations/:language/review', [controllers.sourceItems.TranslationReviews, 'review'])
					.as('translations.review')
					.use(middleware.acl(reviewTranslationAcl));

				router
					.post('/:id/translations/:language/approve', [controllers.sourceItems.TranslationReviews, 'approve'])
					.as('translations.approve')
					.use(middleware.acl(approveTranslationAcl));

				router
					.post('/:id/translations/:language/request-changes', [
						controllers.sourceItems.TranslationReviews,
						'requestChanges',
					])
					.as('translations.requestChanges')
					.use(middleware.acl(reviewTranslationAcl));

				router
					.put('/:id/translations/:language', [controllers.sourceItems.Translations, 'update'])
					.as('translations.update')
					.use(middleware.acl(updateTranslationAcl));

				router
					.group(() => {
						router.get('/', [controllers.sourceItems.Discussions, 'index']).as('index');
						router.post('/', [controllers.sourceItems.Discussions, 'store']).as('store');
						router.post('/:threadId/replies', [controllers.sourceItems.Discussions, 'reply']).as('reply');
						router.post('/:threadId/resolve', [controllers.sourceItems.Discussions, 'resolve']).as('resolve');
						router.post('/:threadId/reopen', [controllers.sourceItems.Discussions, 'reopen']).as('reopen');
					})
					.prefix('/:id/discussions')
					.as('discussions')
					.use(middleware.acl({ permission: PERMISSION.ViewProject, scope: 'project' }));

				router.get('/create', [controllers.sourceItems.Keys, 'create']).as('create').use(middleware.acl(createKeyAcl));

				router.post('/', [controllers.sourceItems.Keys, 'store']).as('store').use(middleware.acl(createKeyAcl));

				router.get('/:id/edit', [controllers.sourceItems.Keys, 'edit']).as('edit').use(middleware.acl(viewKeys));

				router.put('/:id', [controllers.sourceItems.Keys, 'update']).as('update').use(middleware.acl(editKeyAcl));

				router
					.post('/:id/archive', [controllers.sourceItems.Keys, 'archive'])
					.as('archive')
					.use(middleware.acl(archiveKeyAcl));

				router.delete('/:id', [controllers.sourceItems.Keys, 'trash']).as('trash').use(middleware.acl(trashKeyAcl));

				router
					.post('/:id/restore', [controllers.sourceItems.Keys, 'restore'])
					.as('restore')
					.use(middleware.acl(restoreKeyAcl));
			})
			.prefix(':projectId/keys')
			.as('keys');

		router
			.group(() => {
				router.get('/', [controllers.sourceItems.Translations, 'index']).as('index').use(middleware.acl(viewKeys));
			})
			.prefix(':projectId/translations')
			.as('translations');
	})
	.prefix('projects')
	.use(middleware.auth())
	.as('projects');
