import router from '@adonisjs/core/services/router';

import { controllers } from '#generated/controllers';
import { PERMISSION } from '#permissions/lib/catalogue';
import { middleware } from '#start/kernel';
import { throttle } from '#start/limiter';

const manageGlobalMembers = {
	permission: PERMISSION.ManageMembers,
	scope: 'global',
	redirectTo: 'projects.index',
} as const;
const manageProjectMembers = {
	permission: PERMISSION.ManageMembers,
	scope: 'project',
	redirectTo: 'projects.index',
} as const;

function registerMembershipActions() {
	router
		.group(() => {
			router.post('/', [controllers.memberships.Invitations, 'store']).as('store');
			router.get('/:id/link', [controllers.memberships.Invitations, 'link']).as('link');
			router.post('/:id/resend', [controllers.memberships.Invitations, 'resend']).as('resend');
			router.delete('/:id', [controllers.memberships.Invitations, 'destroy']).as('destroy');
		})
		.prefix('invitations')
		.as('invitations');

	router
		.group(() => {
			router.put('/:id', [controllers.memberships.Memberships, 'update']).as('update');
			router.delete('/:id', [controllers.memberships.Memberships, 'destroy']).as('destroy');
		})
		.prefix('memberships')
		.as('memberships');
}

router
	.group(() => {
		router
			.get('/', [controllers.memberships.Admin, 'index'])
			.as('index')
			.title('Admin')
			.use(middleware.acl(manageGlobalMembers));

		router.group(registerMembershipActions).use(middleware.acl(manageGlobalMembers));
	})
	.prefix('admin')
	.use(middleware.auth())
	.as('admin');

router
	.group(() => {
		router.group(registerMembershipActions).prefix(':projectId').use(middleware.acl(manageProjectMembers));
	})
	.prefix('projects')
	.use(middleware.auth())
	.as('projects');

router
	.group(() => {
		router.get('/:token', [controllers.memberships.InvitationAcceptance, 'show']).as('show');

		router.post('/:token/accept', [controllers.memberships.InvitationAcceptance, 'accept']).as('accept');
	})
	.prefix('invitations')
	.as('invitations')
	.use(throttle);
