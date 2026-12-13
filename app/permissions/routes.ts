import router from '@adonisjs/core/services/router';

import { controllers } from '#generated/controllers';
import { PERMISSION } from '#permissions/lib/catalogue';
import { middleware } from '#start/kernel';

router
	.group(() => {
		router
			.get('/roles/create', [controllers.permissions.Roles, 'create'])
			.as('roles.create')
			.use(middleware.acl(PERMISSION.ManageMembers));

		router
			.post('/roles', [controllers.permissions.Roles, 'store'])
			.as('roles.store')
			.use(middleware.acl(PERMISSION.ManageMembers));

		router
			.delete('/roles/:slug', [controllers.permissions.Roles, 'destroy'])
			.as('roles.destroy')
			.use(middleware.acl(PERMISSION.ManageMembers));
	})
	.prefix('admin')
	.use(middleware.auth())
	.as('admin');
