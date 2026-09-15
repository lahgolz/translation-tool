import router from '@adonisjs/core/services/router';

import { controllers } from '#generated/controllers';
import { middleware } from '#start/kernel';

router
	.group(() => {
		router
			.group(() => {
				router.get('login', [controllers.auth.Session, 'create']).as('create');
				router.post('login', [controllers.auth.Session, 'store']).as('store');
			})
			.use(middleware.guest());

		router.post('logout', [controllers.auth.Session, 'destroy']).as('destroy').use(middleware.auth());
	})
	.as('session');

router
	.group(() => {
		router.get('forgot-password', [controllers.auth.PasswordResets, 'create']).as('create');

		router.post('forgot-password', [controllers.auth.PasswordResets, 'store']).as('store');

		router.get('reset-password/:token', [controllers.auth.PasswordResets, 'edit']).as('edit');

		router.post('reset-password', [controllers.auth.PasswordResets, 'update']).as('update');
	})
	.use(middleware.guest())
	.as('password_resets');
