import factory from '@adonisjs/lucid/factories';
import normalizeEmail from 'validator/lib/normalizeEmail.js';

import User from '#users/models/user';

export const UserFactory = factory
	.define(User, ({ faker }) => {
		return {
			email: normalizeEmail.default(faker.internet.email().toLowerCase()) as string,
			password: faker.internet.password(),
		};
	})
	.build();
