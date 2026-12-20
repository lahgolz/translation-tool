import { withAuthFinder } from '@adonisjs/auth/mixins/lucid';
import { compose } from '@adonisjs/core/helpers';
import hash from '@adonisjs/core/services/hash';
import { beforeCreate, beforeSave } from '@adonisjs/lucid/orm';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';
import { hasPermissions, MorphMap } from '@holoyan/adonisjs-permissions';
import type { AclModelInterface } from '@holoyan/adonisjs-permissions/types';

import { UserSchema } from '#database/schema';

import { normalizeAccountEmail } from '../lib/account_email.ts';

export const INITIAL_AUTH_VERSION = 1;

const UserBase = compose(UserSchema, withAuthFinder(hash), hasPermissions());
type AuthFinder = ThisParameterType<typeof UserBase.findForAuth>;

@MorphMap('users')
export default class User extends UserBase implements AclModelInterface {
	@beforeCreate()
	static assignDefaultAuthVersion(user: User) {
		// oxlint-disable-next-line typescript/no-unnecessary-condition - undefined at runtime pre-insert, despite the generated type
		user.authVersion ??= INITIAL_AUTH_VERSION;
	}

	@beforeSave()
	static normalizeEmail(user: User) {
		if ('email' in user.$dirty) {
			user.email = normalizeAccountEmail(user.email);
		}
	}

	static async findByEmail(email: string, client?: QueryClientContract) {
		return this.findBy('email', normalizeAccountEmail(email), { client });
	}

	static override async findForAuth<T extends AuthFinder>(this: T, uids: string[], value: string) {
		return super.findForAuth<T>(uids, normalizeAccountEmail(value));
	}

	getModelId() {
		return this.id;
	}
}
