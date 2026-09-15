import router from '@adonisjs/core/services/router';

import { controllers } from '#generated/controllers';
import { middleware } from '#start/kernel';

const viewProject = { permission: 'project.view', scope: 'project', redirectTo: 'projects.index' } as const;
const manageProject = { permission: 'project.manage', scope: 'project', redirectTo: 'projects.show' } as const;
const viewProjectSettings = {
	permission: ['project.manage', 'members.manage'],
	scope: 'project' as const,
	redirectTo: 'projects.show',
};

router
	.group(() => {
		router
			.get('/', [controllers.projects.Projects, 'index'])
			.as('index')
			.title('Projects')
			.use(middleware.acl({ permission: 'project.view', scope: 'any' }));

		router.post('/', [controllers.projects.Projects, 'store']).as('store').use(middleware.acl('project.manage'));

		router.get('/create', [controllers.projects.Projects, 'create']).as('create').use(middleware.acl('project.manage'));

		router.get('/:slug', [controllers.projects.Projects, 'show']).as('show').use(middleware.acl(viewProject));

		router.put('/:slug', [controllers.projects.Projects, 'update']).as('update').use(middleware.acl(manageProject));

		router
			.get('/:slug/settings', [controllers.projects.Projects, 'settings'])
			.as('settings')
			.use(middleware.acl(viewProjectSettings));

		router
			.group(() => {
				router
					.post('/:slug/picture', [controllers.projects.ProjectPictures, 'store'])
					.as('store')
					.use(middleware.acl(manageProject));

				router
					.delete('/:slug/picture', [controllers.projects.ProjectPictures, 'destroy'])
					.as('destroy')
					.use(middleware.acl(manageProject));
			})
			.as('picture');

		router
			.group(() => {
				router
					.post('/:slug/languages', [controllers.projects.ProjectLanguages, 'store'])
					.as('store')
					.use(middleware.acl(manageProject));

				router
					.delete('/:slug/languages/:language', [controllers.projects.ProjectLanguages, 'destroy'])
					.as('destroy')
					.use(middleware.acl(manageProject));

				router
					.put('/:slug/languages/:language/default', [controllers.projects.ProjectLanguages, 'setDefault'])
					.as('default')
					.use(middleware.acl(manageProject));
			})
			.as('languages');
	})
	.prefix('projects')
	.use(middleware.auth())
	.as('projects');
