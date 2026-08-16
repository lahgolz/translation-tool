import factory from '@adonisjs/lucid/factories';
import validator from 'validator';

import User from '#users/models/user';

export const UserFactory = factory
	.define(User, ({ faker }) => {
		return {
			email: validator.normalizeEmail(faker.internet.email().toLowerCase()) as string,
			password: faker.internet.password(),
		};
	})
	.build();
