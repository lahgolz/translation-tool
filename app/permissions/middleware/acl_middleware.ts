import type { HttpContext } from '@adonisjs/core/http';
import router from '@adonisjs/core/services/router';
import type { NextFn } from '@adonisjs/core/types/http';

import permissionResolver from '#memberships/services/permission_resolver';
import Project from '#projects/models/project';
import type User from '#users/models/user';

export type AclScope = 'global' | 'project' | 'any';
export type AclOptions = string | { permission: string | string[]; scope: AclScope; redirectTo?: string };

export default class AclMiddleware {
	async handle(context: HttpContext, next: NextFn, options: AclOptions) {
		const { permission, scope, redirectTo }: { permission: string | string[]; scope: AclScope; redirectTo?: string } =
			typeof options === 'string' ? { permission: options, scope: 'global' } : options;

		const user = context.auth.user;
		const isAllowed = user && (await this.isAllowed(context, user, permission, scope));

		if (!isAllowed) {
			if (redirectTo) {
				context.session.flash('error', "You don't have permission to do that.");

				return context.response.redirect().toPath(router.makeUrl(redirectTo, context.params));
			}

			return context.response.abort({ message: 'Forbidden' }, 403);
		}

		return next();
	}

	private async isAllowed(context: HttpContext, user: User, permission: string | string[], scope: AclScope) {
		if (scope === 'any') {
			return permissionResolver.canInAnyScope(user, permission);
		}

		if (scope === 'project') {
			const project = await Project.findBy('slug', context.params.slug);

			if (!project) {
				return false;
			}

			return permissionResolver.can(user, permission, project);
		}

		return permissionResolver.can(user, permission);
	}
}
