import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import { urlFor } from '@adonisjs/core/services/url_builder';
import type { NextFn } from '@adonisjs/core/types/http';

import { PermissionResolver } from '#memberships/services/permission_resolver';
import { ProjectQuery } from '#projects/queries/project_query';
import type User from '#users/models/user';

import { recognizedProject, rememberProjectScope } from './project_scope.ts';

const HTTP_FORBIDDEN = 403;

export type AclScope = 'global' | 'project' | 'any';
export type AclOptions = string | { permission: string | string[]; scope: AclScope; redirectTo?: string };

@inject()
export default class AclMiddleware {
	constructor(
		private permissionResolver: PermissionResolver,
		private projectQuery: ProjectQuery,
	) {}

	async handle(context: HttpContext, next: NextFn, options: AclOptions) {
		const { permission, scope, redirectTo }: { permission: string | string[]; scope: AclScope; redirectTo?: string } =
			typeof options === 'string' ? { permission: options, scope: 'global' } : options;

		const user = context.auth.user;
		const isAllowed = user && (await this.isAllowed({ context, user, permission, scope }));

		if (!isAllowed) {
			if (redirectTo) {
				context.session.flash('error', "You don't have permission to do that.");

				const buildUrl = urlFor as unknown as (routeName: string, params: Record<string, string>) => string;

				return context.response.redirect().toPath(buildUrl(redirectTo, context.params));
			}

			return context.response.abort({ message: 'Forbidden' }, HTTP_FORBIDDEN);
		}

		return next();
	}

	private async isAllowed({
		context,
		user,
		permission,
		scope,
	}: {
		context: HttpContext;
		user: User;
		permission: string | string[];
		scope: AclScope;
	}) {
		if (scope === 'any') {
			return this.permissionResolver.canInAnyScope(user, permission);
		}

		if (scope === 'project') {
			const project =
				recognizedProject(context) ?? (await this.projectQuery.findOptionalById(context.params.projectId));

			if (!project) {
				return false;
			}

			const isAllowed = await this.permissionResolver.can(user, permission, project);

			if (isAllowed) {
				rememberProjectScope(context, project);
			}

			return isAllowed;
		}

		const isAllowed = await this.permissionResolver.can(user, permission);

		if (isAllowed) {
			rememberProjectScope(context, null);
		}

		return isAllowed;
	}
}
