import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import mail from '@adonisjs/mail/services/main';
import { test } from '@japa/runner';
import { mock } from 'node:test';

import Token, { TokenType } from '#common/models/token';
import { compete, waitForBlocked } from '#test-helpers/concurrency';
import { createTestUser } from '#test-helpers/users';
import User from '#users/models/user';

import ResetPasswordNotification from '../../mails/reset_password_notification.ts';
import { PasswordResetService } from '../../services/password_reset_service.ts';

const passwordResetService = await app.container.make(PasswordResetService);

test.group('Concurrent password resets', () => {
	test('commits exactly one full reset of a link that is submitted twice', async ({ assert }) => {
		const user = await createTestUser('concurrent-reset@example.com');
		const token = await passwordResetService.generateFor(user);
		const passwords = ['first-password', 'second-password'];
		const results = await compete(
			async (transaction) => User.query({ client: transaction }).where('id', user.id).forUpdate().firstOrFail(),
			() => passwords.map(async (password) => passwordResetService.resetPassword(token, password)),
		);

		assert.sameMembers(results, [true, false]);

		const updated = await User.verifyCredentials(user.email, passwords[results.indexOf(true)]);

		assert.equal(updated.authVersion, user.authVersion + 1);
	});

	test('keeps exactly one link when reset requests race', async ({ assert }) => {
		const user = await createTestUser('concurrent-issue@example.com');

		await compete(
			async (transaction) => User.query({ client: transaction }).where('id', user.id).forUpdate().firstOrFail(),
			() => [passwordResetService.generateFor(user), passwordResetService.generateFor(user)],
		);

		const tokens = await Token.query().where('userId', user.id).where('type', TokenType.PasswordReset);

		assert.lengthOf(tokens, 1);
	});

	test('lets the replacement link survive a concurrent submission of the previous link', async ({ assert }) => {
		const user = await createTestUser('concurrent-reissue@example.com');
		const previous = await passwordResetService.generateFor(user);
		const [reset, replacement] = await compete(
			async (transaction) => User.query({ client: transaction }).where('id', user.id).forUpdate().firstOrFail(),
			() => [passwordResetService.resetPassword(previous, 'first-password'), passwordResetService.generateFor(user)],
		);

		assert.isFalse(await passwordResetService.resetPassword(previous, 'stale-password'));
		assert.isTrue(await passwordResetService.resetPassword(replacement, 'second-password'));

		const updated = await User.verifyCredentials(user.email, 'second-password');

		assert.equal(updated.authVersion, user.authVersion + (reset ? 2 : 1));
	});
	test('preserves the successful retry when a concurrent replacement cannot be queued', async ({ assert }) => {
		const user = await createTestUser('concurrent-queue@example.com');
		const previous = await passwordResetService.generateFor(user);
		const entered = Promise.withResolvers<boolean>();
		const release = Promise.withResolvers<boolean>();
		let queuedUrl = '';
		let attempts = 0;
		const messenger = mock.method(mail, 'sendLater', async (notification: ResetPasswordNotification) => {
			attempts += 1;

			if (attempts === 1) {
				entered.resolve(true);

				await release.promise;

				throw new Error('Queue unavailable');
			}

			queuedUrl = notification.resetUrl;
		});
		const blocker = await database.transaction();
		let first: Promise<void> | undefined;
		let retry: Promise<void> | undefined;

		try {
			await User.query({ client: blocker }).where('id', user.id).forUpdate().firstOrFail();

			first = passwordResetService.requestReset(user.email);

			void Promise.allSettled([first]);

			const [firstPid] = await waitForBlocked(blocker);

			await blocker.commit();

			const completed = async () => {
				await first;

				throw new Error('The first reset completed without entering the mail barrier.');
			};

			await Promise.race([entered.promise, completed()]);

			retry = passwordResetService.requestReset(user.email);

			void Promise.allSettled([retry]);
			await waitForBlocked(firstPid);
		} finally {
			release.resolve(true);

			try {
				if (!blocker.isCompleted) {
					await blocker.rollback();
				}

				await Promise.allSettled([first, retry]);
			} finally {
				messenger.mock.restore();
			}
		}

		await Promise.all([first, retry]);

		const token = new URL(queuedUrl).pathname.split('/').pop();

		if (!token) {
			throw new Error('Expected the successful reset token.');
		}

		assert.isFalse(await passwordResetService.resetPassword(previous, 'stale-password'));
		assert.isTrue(await passwordResetService.resetPassword(token, 'new-secret123'));
		assert.isFalse(await passwordResetService.resetPassword(token, 'second-password'));
	}).skip(database.connection().dialect.name !== 'postgres', 'Requires independent PostgreSQL row locks');
});
