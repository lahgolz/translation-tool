import app from '@adonisjs/core/services/app';
import database from '@adonisjs/lucid/services/db';
import mail from '@adonisjs/mail/services/main';
import { test } from '@japa/runner';
import { mock } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import Token, { TokenType } from '#common/models/token';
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
		const first = passwordResetService.requestReset(user.email);
		let retry: Promise<void> | undefined;

		try {
			await entered.promise;

			retry = passwordResetService.requestReset(user.email);

			let isWaiting = false;

			for (let attempt = 0; attempt < 100; attempt += 1) {
				const { rows } = await database.rawQuery<{ rows: { waiting: boolean }[] }>(`
					select exists (
						select 1 from pg_stat_activity
						where datname = current_database()
						  and wait_event_type = 'Lock'
						  and query like '%from "users"%for update%'
					) as waiting
				`);

				if (rows[0].waiting) {
					isWaiting = true;

					break;
				}

				await delay(50);
			}

			assert.isTrue(isWaiting, 'The replacement must wait for the account lock');
		} finally {
			release.resolve(true);

			try {
				await Promise.all([first, retry]);
			} finally {
				messenger.mock.restore();
			}
		}

		const token = new URL(queuedUrl).pathname.split('/').pop();

		if (!token) {
			throw new Error('Expected the successful reset token.');
		}

		assert.isFalse(await passwordResetService.resetPassword(previous, 'stale-password'));
		assert.isTrue(await passwordResetService.resetPassword(token, 'new-secret123'));
		assert.isFalse(await passwordResetService.resetPassword(token, 'second-password'));
	}).skip(database.connection().dialect.name !== 'postgres', 'Requires independent PostgreSQL row locks');
});
