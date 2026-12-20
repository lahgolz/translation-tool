import { beforeSave, belongsTo, hasMany, manyToMany, scope } from '@adonisjs/lucid/orm';
import type { BelongsTo, HasMany, ManyToMany } from '@adonisjs/lucid/types/relations';
import { Permission } from '@holoyan/adonisjs-permissions';
import { DateTime } from 'luxon';

import { InvitationSchema } from '#database/schema';
import Role from '#permissions/models/role';
import Project from '#projects/models/project';
import { normalizeAccountEmail } from '#users/lib/account_email';
import User from '#users/models/user';

import InvitationLanguage from './invitation_language.ts';

export default class Invitation extends InvitationSchema {
	static readonly pending = scope((query) => {
		query.whereNull('acceptedAt').where('expiresAt', '>=', DateTime.now().toSQL());
	});

	@beforeSave()
	static normalizeEmail(invitation: Invitation) {
		if ('email' in invitation.$dirty) {
			invitation.email = normalizeAccountEmail(invitation.email);
		}
	}

	@belongsTo(() => Project)
	declare project: BelongsTo<typeof Project> | null;

	@belongsTo(() => Role)
	declare role: BelongsTo<typeof Role> | null;

	@belongsTo(() => User, { foreignKey: 'invitedByUserId' })
	declare invitedBy: BelongsTo<typeof User> | null;

	@manyToMany(() => Permission, {
		pivotTable: 'invitation_permissions',
		pivotForeignKey: 'invitation_id',
		pivotRelatedForeignKey: 'permission_id',
		pivotTimestamps: true,
	})
	declare permissions: ManyToMany<typeof Permission>;

	@hasMany(() => InvitationLanguage)
	declare languages: HasMany<typeof InvitationLanguage>;

	get isGlobal() {
		return this.projectId === null;
	}

	get isAccepted() {
		return this.acceptedAt !== null;
	}

	get isExpired() {
		return this.expiresAt < DateTime.now();
	}

	get isPending() {
		return !this.isAccepted && !this.isExpired;
	}
}
