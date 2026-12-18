import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import Token, { TokenType } from '#common/models/token';
import { createTestUser } from '#test-helpers/users';
import User from '#users/models/user';

import { PasswordResetService } from '../../services/password_reset_service.ts';

const passwordResetService = await app.container.make(PasswordResetService);

test.group('Concurrent password resets', () => {
	test('commits exactly one full reset of a link that is submitted twice', async ({ assert }) => {
		const user = await createTestUser('concurrent-reset@example.com');
		const token = await passwordResetService.generateFor(user);
		const passwords = ['first-password', 'second-password'];
		const results = await Promise.all(
			passwords.map(async (password) => passwordResetService.resetPassword(token, password)),
		);

		assert.sameMembers(results, [true, false]);

		const updated = await User.verifyCredentials(user.email, passwords[results.indexOf(true)]);

		assert.equal(updated.authVersion, user.authVersion + 1);
	});

	test('keeps exactly one link when reset requests race', async ({ assert }) => {
		const user = await createTestUser('concurrent-issue@example.com');

		await Promise.all([passwordResetService.generateFor(user), passwordResetService.generateFor(user)]);

		const tokens = await Token.query().where('userId', user.id).where('type', TokenType.PasswordReset);

		assert.lengthOf(tokens, 1);
	});

	test('lets the replacement link survive a concurrent submission of the previous link', async ({ assert }) => {
		const user = await createTestUser('concurrent-reissue@example.com');
		const previous = await passwordResetService.generateFor(user);
		const [reset, replacement] = await Promise.all([
			passwordResetService.resetPassword(previous, 'first-password'),
			passwordResetService.generateFor(user),
		]);

		assert.isFalse(await passwordResetService.resetPassword(previous, 'stale-password'));
		assert.isTrue(await passwordResetService.resetPassword(replacement, 'second-password'));

		const updated = await User.verifyCredentials(user.email, 'second-password');

		assert.equal(updated.authVersion, user.authVersion + (reset ? 2 : 1));
	});
});
