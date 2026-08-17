import { withAuthFinder } from '@adonisjs/auth/mixins/lucid';
import { compose } from '@adonisjs/core/helpers';
import hash from '@adonisjs/core/services/hash';
import { beforeCreate } from '@adonisjs/lucid/orm';
import { hasPermissions, MorphMap } from '@holoyan/adonisjs-permissions';
import type { AclModelInterface } from '@holoyan/adonisjs-permissions/types';

import { UserSchema } from '#database/schema';

@MorphMap('users')
export default class User
	extends compose(UserSchema, withAuthFinder(hash), hasPermissions())
	implements AclModelInterface
{
	getModelId() {
		return this.id;
	}

	@beforeCreate()
	static assignDefaultAuthVersion(user: User) {
		// oxlint-disable-next-line typescript/no-unnecessary-condition - undefined at runtime pre-insert, despite the generated type
		user.authVersion ??= 1;
	}
}
