import app from '@adonisjs/core/services/app';
import testUtils from '@adonisjs/core/services/test_utils';
import mail from '@adonisjs/mail/services/main';
import { test, timeTravel } from '@japa/runner';
import { mock } from 'node:test';

import Token, { TokenType } from '#common/models/token';
import { createTestUser, TEST_USER_PASSWORD } from '#test-helpers/users';
import User from '#users/models/user';

import ResetPasswordNotification from '../../mails/reset_password_notification.ts';
import { PasswordResetService } from '../../services/password_reset_service.ts';

const passwordResetService = await app.container.make(PasswordResetService);

test.group('Password reset', (group) => {
	group.each.setup(async () => testUtils.db().wrapInGlobalTransaction());

	test('renders the forgot password page for a guest', async ({ client }) => {
		const response = await client.get('/forgot-password').withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('auth/forgot-password');
	});

	test('renders the reset password page with the token', async ({ client }) => {
		const response = await client.get('/reset-password/some-token').withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('auth/reset-password');
		response.assertInertiaPropsContains({ token: 'some-token' });
	});

	test('redirects an authenticated user away from the forgot password page', async ({ client }) => {
		const user = await createTestUser();

		const response = await client.get('/forgot-password').loginAs(user);

		response.assertRedirectsTo('/');
	});

	test('redirects an authenticated user away from the reset password page', async ({ client }) => {
		const user = await createTestUser();

		const response = await client.get('/reset-password/some-token').loginAs(user);

		response.assertRedirectsTo('/');
	});

	test('requires a valid email to request a reset', async ({ client }) => {
		const response = await client
			.post('/forgot-password')
			.withInertia()
			.withCsrfToken()
			.header('referer', '/forgot-password')
			.form({ email: 'not-an-email' });

		response.assertInertiaPropsContains({
			errors: {
				email: 'The email field must be a valid email address',
			},
		});
	});

	test('rejects a forgot password request without a CSRF token', async ({ client }) => {
		using fake = mail.fake();

		const user = await createTestUser();

		const response = await client.post('/forgot-password').redirects(0).form({ email: user.email });

		response.assertStatus(302);
		fake.mails.assertNoneQueued();
	});

	test('sends a reset email when the account exists', async ({ client }) => {
		using fake = mail.fake();

		const user = await createTestUser();

		const response = await client.post('/forgot-password').redirects(0).withCsrfToken().form({ email: user.email });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage(
			'success',
			'If an account exists for that email, we sent a link to reset the password.',
		);
		fake.mails.assertQueued(ResetPasswordNotification, ({ message }) => message.hasTo(user.email));
	});

	test('does not reveal whether the account exists', async ({ client }) => {
		using fake = mail.fake();

		const response = await client
			.post('/forgot-password')
			.redirects(0)
			.withCsrfToken()
			.form({ email: 'nobody@example.com' });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage(
			'success',
			'If an account exists for that email, we sent a link to reset the password.',
		);
		fake.mails.assertNoneQueued();
	});

	test('resets the password with a valid token', async ({ client }) => {
		using fake = mail.fake();

		const user = await createTestUser();

		await client.post('/forgot-password').withCsrfToken().form({ email: user.email });

		let resetUrl = '';

		fake.mails.assertQueued(ResetPasswordNotification, (resetMail) => {
			resetUrl = resetMail.resetUrl;

			return resetMail.message.hasTo(user.email);
		});

		const token = new URL(resetUrl).pathname.split('/').pop();

		const response = await client
			.post('/reset-password')
			.redirects(0)
			.withCsrfToken()
			.form({ token, password: 'new-secret123', password_confirmation: 'new-secret123' });

		response.assertHeader('location', '/login');
		response.assertFlashMessage('success', 'Your password has been reset. You can now log in.');

		await User.verifyCredentials(user.email, 'new-secret123');
	});

	test('deletes the token so it cannot be reused', async ({ client }) => {
		const user = await createTestUser();
		const token = await passwordResetService.generateFor(user);

		await client
			.post('/reset-password')
			.withCsrfToken()
			.form({ token, password: 'new-secret123', password_confirmation: 'new-secret123' });

		const response = await client
			.post('/reset-password')
			.redirects(0)
			.withCsrfToken()
			.form({ token, password: 'another-secret123', password_confirmation: 'another-secret123' });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage('error', 'This password reset link is invalid or has expired.');
	});

	test('rejects an expired token', async ({ client }) => {
		const user = await createTestUser();
		const token = await passwordResetService.generateFor(user);

		timeTravel('2 hours');

		const response = await client
			.post('/reset-password')
			.redirects(0)
			.withCsrfToken()
			.form({ token, password: 'new-secret123', password_confirmation: 'new-secret123' });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage('error', 'This password reset link is invalid or has expired.');
	});

	test('rejects an unknown token', async ({ client }) => {
		const response = await client
			.post('/reset-password')
			.redirects(0)
			.withCsrfToken()
			.form({ token: 'unknown-token', password: 'new-secret123', password_confirmation: 'new-secret123' });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage('error', 'This password reset link is invalid or has expired.');
	});

	test('keeps the password, session version, and reset link when the password write fails', async ({ assert }) => {
		const user = await createTestUser();
		const { authVersion, password } = user;
		const token = await passwordResetService.generateFor(user);
		const failedSave = mock.method(User.prototype, 'save', async () => {
			throw new Error('Password write failed');
		});

		try {
			await assert.rejects(
				async () => passwordResetService.resetPassword(token, 'new-secret123'),
				/Password write failed/,
			);
		} finally {
			failedSave.mock.restore();
		}

		await user.refresh();
		assert.equal(user.password, password);
		assert.equal(user.authVersion, authVersion);
		assert.isTrue(await passwordResetService.resetPassword(token, 'new-secret123'));
	});

	test('throttles repeated reset requests for the same recipient', async ({ client }) => {
		using fake = mail.fake();
		const user = await createTestUser('throttle-reset@example.com');

		for (let attempt = 0; attempt < 5; attempt += 1) {
			await client.post('/forgot-password').withCsrfToken().form({ email: user.email });
		}

		fake.mails.assertQueuedCount(ResetPasswordNotification, 5);

		const response = await client.post('/forgot-password').redirects(0).withCsrfToken().form({ email: user.email });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage(
			'success',
			'If an account exists for that email, we sent a link to reset the password.',
		);
		fake.mails.assertQueuedCount(ResetPasswordNotification, 5);
	});

	test('invalidates a previous token when a new reset is requested', async ({ client }) => {
		const user = await createTestUser();
		const firstToken = await passwordResetService.generateFor(user);

		await client.post('/forgot-password').withCsrfToken().form({ email: user.email });

		const response = await client
			.post('/reset-password')
			.redirects(0)
			.withCsrfToken()
			.form({ token: firstToken, password: 'new-secret123', password_confirmation: 'new-secret123' });

		response.assertHeader('location', '/forgot-password');
		response.assertFlashMessage('error', 'This password reset link is invalid or has expired.');
	});

	test('the old password no longer works after a successful reset', async ({ client }) => {
		const user = await createTestUser();
		const token = await passwordResetService.generateFor(user);

		await client
			.post('/reset-password')
			.withCsrfToken()
			.form({ token, password: 'new-secret123', password_confirmation: 'new-secret123' });

		const response = await client
			.post('/login')
			.redirects(0)
			.withCsrfToken()
			.form({ email: user.email, password: TEST_USER_PASSWORD });

		response.assertSessionMissing('auth_web');
		response.assertFlashMessage('error', 'Invalid email or password');
	});

	test('invalidates an existing login session after a successful reset', async ({ client, assert }) => {
		const user = await createTestUser();
		const initialVersion = user.authVersion;
		const token = await passwordResetService.generateFor(user);
		const login = await client
			.post('/login')
			.redirects(0)
			.withCsrfToken()
			.form({ email: user.email, password: TEST_USER_PASSWORD });

		login.assertSession('auth_web', user.id);
		login.assertSession('authVersion', initialVersion);

		await client
			.post('/reset-password')
			.withCsrfToken()
			.form({ token, password: 'new-secret123', password_confirmation: 'new-secret123' });

		await user.refresh();
		assert.equal(user.authVersion, initialVersion + 1);

		const stale = await client.get('/projects').redirects(0).withSession(login.session());
		stale.assertHeader('location', '/login');
		stale.assertSessionMissing('auth_web');
	});

	test('requires the new password to meet the minimum length', async ({ client }) => {
		const user = await createTestUser();
		const token = await passwordResetService.generateFor(user);

		const response = await client
			.post('/reset-password')
			.withInertia()
			.withCsrfToken()
			.header('referer', `/reset-password/${token}`)
			.form({ token, password: 'short', password_confirmation: 'short' });

		response.assertInertiaPropsContains({
			errors: {
				password: 'The password field must have at least 8 characters',
			},
		});
	});

	test('requires the password confirmation to match', async ({ client }) => {
		const user = await createTestUser();
		const token = await passwordResetService.generateFor(user);

		const response = await client
			.post('/reset-password')
			.withInertia()
			.withCsrfToken()
			.header('referer', `/reset-password/${token}`)
			// oxlint-disable-next-line sonarjs/no-hardcoded-passwords -- Deliberately mismatched test passwords.
			.form({ token, password: 'new-secret123', password_confirmation: 'does-not-match' });

		response.assertInertiaPropsContains({
			errors: {
				password_confirmation: 'The password field and password_confirmation field must be the same',
			},
		});
	});

	test('rejects a reset password request without a CSRF token', async ({ client }) => {
		const user = await createTestUser();
		const token = await passwordResetService.generateFor(user);

		const response = await client
			.post('/reset-password')
			.redirects(0)
			.form({ token, password: 'new-secret123', password_confirmation: 'new-secret123' });

		response.assertStatus(302);

		await User.verifyCredentials(user.email, TEST_USER_PASSWORD);
	});
});

test.group('Concurrent password resets', (group) => {
	group.each.setup(async () => testUtils.db().truncate());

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
