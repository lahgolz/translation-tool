import { belongsTo, hasMany, manyToMany } from '@adonisjs/lucid/orm';
import type { BelongsTo, HasMany, ManyToMany } from '@adonisjs/lucid/types/relations';
import { Permission } from '@holoyan/adonisjs-permissions';

import { MembershipSchema } from '#database/schema';
import Role from '#permissions/models/role';
import Project from '#projects/models/project';
import User from '#users/models/user';

import MembershipLanguage from './membership_language.ts';

export default class Membership extends MembershipSchema {
	@belongsTo(() => User)
	declare user: BelongsTo<typeof User>;

	@belongsTo(() => Project)
	declare project: BelongsTo<typeof Project> | null;

	@belongsTo(() => Role)
	declare role: BelongsTo<typeof Role> | null;

	@manyToMany(() => Permission, {
		pivotTable: 'membership_permissions',
		pivotForeignKey: 'membership_id',
		pivotRelatedForeignKey: 'permission_id',
		pivotTimestamps: true,
	})
	declare permissions: ManyToMany<typeof Permission>;

	@hasMany(() => MembershipLanguage)
	declare languages: HasMany<typeof MembershipLanguage>;

	get isGlobal() {
		return this.projectId === null;
	}
}
