import router from '@adonisjs/core/services/router';

import { controllers } from '#generated/controllers';
import { PERMISSION } from '#permissions/lib/catalogue';
import { middleware } from '#start/kernel';

import { PROJECT_SETTINGS } from './policies/project_policy.ts';

const viewProject = { permission: PERMISSION.ViewProject, scope: 'project', redirectTo: 'projects.index' } as const;
const manageProject = { permission: PERMISSION.ManageProject, scope: 'project', redirectTo: 'projects.show' } as const;
const viewProjectSettings = {
	permission: PROJECT_SETTINGS,
	scope: 'project' as const,
	redirectTo: 'projects.show',
};

router
	.group(() => {
		router.get('/', [controllers.projects.Projects, 'index']).as('index').title('Projects');

		router
			.post('/', [controllers.projects.Projects, 'store'])
			.as('store')
			.use(middleware.acl(PERMISSION.ManageProject));

		router
			.get('/create', [controllers.projects.Projects, 'create'])
			.as('create')
			.use(middleware.acl(PERMISSION.ManageProject));

		router.get('/:projectId', [controllers.projects.Projects, 'show']).as('show').use(middleware.acl(viewProject));

		router
			.put('/:projectId', [controllers.projects.Projects, 'update'])
			.as('update')
			.use(middleware.acl(manageProject));

		router
			.get('/:projectId/settings', [controllers.projects.Projects, 'settings'])
			.as('settings')
			.use(middleware.acl(viewProjectSettings));

		router
			.group(() => {
				router
					.post('/:projectId/picture', [controllers.projects.ProjectPictures, 'store'])
					.as('store')
					.use(middleware.acl(manageProject));

				router
					.delete('/:projectId/picture', [controllers.projects.ProjectPictures, 'destroy'])
					.as('destroy')
					.use(middleware.acl(manageProject));
			})
			.as('picture');

		router
			.group(() => {
				router
					.post('/:projectId/languages', [controllers.projects.ProjectLanguages, 'store'])
					.as('store')
					.use(middleware.acl(manageProject));

				router
					.delete('/:projectId/languages/:language', [controllers.projects.ProjectLanguages, 'destroy'])
					.as('destroy')
					.use(middleware.acl(manageProject));

				router
					.put('/:projectId/languages/:language/default', [controllers.projects.ProjectLanguages, 'setDefault'])
					.as('default')
					.use(middleware.acl(manageProject));
			})
			.as('languages');
	})
	.prefix('projects')
	.use(middleware.auth())
	.as('projects');
