import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';
import type { NextFn } from '@adonisjs/core/types/http';
import BaseInertiaMiddleware from '@adonisjs/inertia/inertia_middleware';

import type { InvitationDelivery } from '#memberships/services/invitation_service';
import { PermissionResolver } from '#memberships/services/permission_resolver';
import { PERMISSION } from '#permissions/lib/catalogue';
import type User from '#users/models/user';
import UserTransformer from '#users/transformers/user_transformer';

@inject()
export default class InertiaMiddleware extends BaseInertiaMiddleware {
	constructor(private permissionResolver: PermissionResolver) {
		super();
	}

	async share(context: HttpContext) {
		/**
		 * The share method is called everytime an Inertia page is rendered. In
		 * certain cases, a page may get rendered before the session middleware
		 * or the auth middleware are executed. For example: During a 404 request.
		 *
		 * In that case, we must always assume that HttpContext is not fully hydrated
		 * with all the properties
		 */
		const { auth } = context as Partial<HttpContext>;
		const { inertia } = context;

		/**
		 * Data shared with all Inertia pages. Make sure you are using
		 * transformers for rich data-types like Models.
		 */
		return {
			errors: inertia.always(this.getValidationErrors(context)),
			user: inertia.always(auth?.user ? UserTransformer.transform(auth.user) : undefined),
			canAccessAdminPanel: inertia.always(await this.canAccessAdminPanel(auth?.user)),
		};
	}

	flash(context: HttpContext) {
		const { session } = context as Partial<HttpContext>;

		return {
			success: session?.flashMessages.get('success') as string | undefined,
			error: session?.flashMessages.get('error') as string | undefined,
			invitationDelivery: session?.flashMessages.get('invitationDelivery') as InvitationDelivery | undefined,
		};
	}

	async handle(context: HttpContext, next: NextFn) {
		await this.init(context);

		const output = await next();

		this.dispose(context);

		return output;
	}

	private async canAccessAdminPanel(user?: User) {
		if (!user) {
			return false;
		}

		return this.permissionResolver.can(user, PERMISSION.ManageMembers);
	}
}

declare module '@adonisjs/inertia/types' {
	export interface SharedProps extends InferSharedProps<InertiaMiddleware> {}
}
