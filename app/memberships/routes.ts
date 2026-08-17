import router from '@adonisjs/core/services/router';

import { middleware } from '#start/kernel';
import { throttle } from '#start/limiter';

const manageGlobalMembers = { permission: 'members.manage', scope: 'global', redirectTo: 'projects.index' } as const;
const manageProjectMembers = { permission: 'members.manage', scope: 'project', redirectTo: 'projects.index' } as const;

router
	.group(() => {
		router
			.get('/', [async () => import('./controllers/admin_controller.ts'), 'index'])
			.as('index')
			.title('Admin')
			.use(middleware.acl(manageGlobalMembers));

		router
			.group(() => {
				router.post('/', [async () => import('./controllers/invitations_controller.ts'), 'store']).as('store');

				router
					.post('/:id/resend', [async () => import('./controllers/invitations_controller.ts'), 'resend'])
					.as('resend');

				router.delete('/:id', [async () => import('./controllers/invitations_controller.ts'), 'destroy']).as('destroy');
			})
			.prefix('invitations')
			.as('invitations')
			.use(middleware.acl(manageGlobalMembers));

		router
			.group(() => {
				router.put('/:id', [async () => import('./controllers/memberships_controller.ts'), 'update']).as('update');

				router.delete('/:id', [async () => import('./controllers/memberships_controller.ts'), 'destroy']).as('destroy');
			})
			.prefix('memberships')
			.as('memberships')
			.use(middleware.acl(manageGlobalMembers));
	})
	.prefix('admin')
	.use(middleware.auth())
	.as('admin');

router
	.group(() => {
		router
			.group(() => {
				router.post('/', [async () => import('./controllers/invitations_controller.ts'), 'store']).as('store');

				router
					.post('/:id/resend', [async () => import('./controllers/invitations_controller.ts'), 'resend'])
					.as('resend');

				router.delete('/:id', [async () => import('./controllers/invitations_controller.ts'), 'destroy']).as('destroy');
			})
			.prefix(':slug/invitations')
			.as('invitations')
			.use(middleware.acl(manageProjectMembers));

		router
			.group(() => {
				router.put('/:id', [async () => import('./controllers/memberships_controller.ts'), 'update']).as('update');

				router.delete('/:id', [async () => import('./controllers/memberships_controller.ts'), 'destroy']).as('destroy');
			})
			.prefix(':slug/memberships')
			.as('memberships')
			.use(middleware.acl(manageProjectMembers));
	})
	.prefix('projects')
	.use(middleware.auth())
	.as('projects');

router
	.group(() => {
		router.get('/:token', [async () => import('./controllers/invitation_acceptance_controller.ts'), 'show']).as('show');

		router
			.post('/:token/accept', [async () => import('./controllers/invitation_acceptance_controller.ts'), 'accept'])
			.as('accept');
	})
	.prefix('invitations')
	.as('invitations')
	.use(throttle);
