import router from '@adonisjs/core/services/router';

import { controllers } from '#generated/controllers';
import { middleware } from '#start/kernel';

router
	.group(() => {
		router
			.get('/roles/create', [controllers.permissions.Roles, 'create'])
			.as('roles.create')
			.use(middleware.acl('members.manage'));

		router
			.post('/roles', [controllers.permissions.Roles, 'store'])
			.as('roles.store')
			.use(middleware.acl('members.manage'));

		router
			.delete('/roles/:slug', [controllers.permissions.Roles, 'destroy'])
			.as('roles.destroy')
			.use(middleware.acl('members.manage'));
	})
	.prefix('admin')
	.use(middleware.auth())
	.as('admin');
