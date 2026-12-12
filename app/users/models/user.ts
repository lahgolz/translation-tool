import { withAuthFinder } from '@adonisjs/auth/mixins/lucid';
import { compose } from '@adonisjs/core/helpers';
import hash from '@adonisjs/core/services/hash';
import { beforeCreate } from '@adonisjs/lucid/orm';
import { hasPermissions, MorphMap } from '@holoyan/adonisjs-permissions';
import type { AclModelInterface } from '@holoyan/adonisjs-permissions/types';

import { UserSchema } from '#database/schema';

export const INITIAL_AUTH_VERSION = 1;

@MorphMap('users')
export default class User
	extends compose(UserSchema, withAuthFinder(hash), hasPermissions())
	implements AclModelInterface
{
	@beforeCreate()
	static assignDefaultAuthVersion(user: User) {
		// oxlint-disable-next-line typescript/no-unnecessary-condition - undefined at runtime pre-insert, despite the generated type
		user.authVersion ??= INITIAL_AUTH_VERSION;
	}

	getModelId() {
		return this.id;
	}
}
