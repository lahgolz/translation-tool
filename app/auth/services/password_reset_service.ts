import hash from '@adonisjs/core/services/hash';
import logger from '@adonisjs/core/services/logger';
import { urlFor } from '@adonisjs/core/services/url_builder';
import limiter from '@adonisjs/limiter/services/main';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import mail from '@adonisjs/mail/services/main';
import { DateTime } from 'luxon';
import { randomBytes, createHash } from 'node:crypto';

import Token, { TokenType } from '#common/models/token';
import env from '#start/env';
import { normalizeAccountEmail } from '#users/lib/account_email';
import User from '#users/models/user';

import ResetPasswordNotification from '../mails/reset_password_notification.ts';

const TOKEN_TTL_MINUTES = 60;
const TOKEN_BYTES = 32;
const MAX_RESET_REQUESTS = 5;

class ResetDeliveryFailure extends Error {}

function hashToken(rawToken: string) {
	return createHash('sha256').update(rawToken).digest('hex');
}

export class PasswordResetService {
	async requestResetWithRateLimit(email: string, ip: string) {
		const resetLimiter = limiter.use({ requests: MAX_RESET_REQUESTS, duration: '1 hour', blockDuration: '1 hour' });

		const canonicalEmail = normalizeAccountEmail(email);

		return resetLimiter.attempt(`password_reset_${ip}_${canonicalEmail}`, async () =>
			this.requestReset(canonicalEmail),
		);
	}

	/**
	 * Sends a reset email when an account exists for the given address.
	 * Silently no-ops otherwise, so callers can respond the same way
	 * regardless of whether the account exists.
	 */
	async requestReset(email: string) {
		const user = await User.findByEmail(email);

		if (!user) {
			await hash.make(normalizeAccountEmail(email));

			return;
		}

		try {
			await database.transaction(async (transaction) => {
				const account = await this.lockAccount(user.id, transaction);

				if (!account) {
					return;
				}

				const token = await this.replaceToken(account.id, transaction);
				const resetUrl = urlFor('password_resets.edit', { token }, { prefixUrl: env.get('APP_URL') });

				try {
					await mail.sendLater(new ResetPasswordNotification(account, resetUrl));
				} catch {
					throw new ResetDeliveryFailure();
				}
			});
		} catch (error) {
			if (!(error instanceof ResetDeliveryFailure)) {
				throw error;
			}

			logger.error({ userId: user.id }, 'Could not queue password reset email');
		}
	}

	/**
	 * Consumes a reset token and applies the new password. Returns whether
	 * the token was valid. Bumps the user's auth version so any session
	 * issued before the reset is rejected on its next request.
	 */
	async resetPassword(rawToken: string, newPassword: string) {
		const digest = hashToken(rawToken);
		const candidate = await Token.query()
			.select('userId')
			.where('type', TokenType.PasswordReset)
			.where('token', digest)
			.first();

		if (!candidate) {
			return false;
		}

		return database.transaction(async (transaction) => {
			const user = await this.lockAccount(candidate.userId, transaction);

			if (!user) {
				return false;
			}

			const tokens = this.resetTokens(user.id, transaction);
			const current = await tokens.clone().where('token', digest).first();

			if (!current) {
				return false;
			}

			if (current.expiresAt < DateTime.now()) {
				await current.delete();

				return false;
			}

			await tokens.delete();
			user.password = newPassword;
			user.authVersion += 1;
			await user.save();

			return true;
		});
	}

	/**
	 * Invalidates any previous reset tokens for the user and issues a new one.
	 * Returns the raw token, which is only ever available at generation time.
	 * Locks the user row so concurrent requests can't both pass the delete and
	 * leave more than one valid token for the same user.
	 */
	async generateFor(user: User) {
		return database.transaction(async (transaction) => {
			await this.lockAccount(user.id, transaction);

			return this.replaceToken(user.id, transaction);
		});
	}

	private async replaceToken(userId: number, transaction: TransactionClientContract) {
		const rawToken = randomBytes(TOKEN_BYTES).toString('hex');

		await this.resetTokens(userId, transaction).delete();
		await Token.create(
			{
				userId,
				type: TokenType.PasswordReset,
				token: hashToken(rawToken),
				expiresAt: DateTime.now().plus({ minutes: TOKEN_TTL_MINUTES }),
			},
			{ client: transaction },
		);

		return rawToken;
	}

	private async lockAccount(userId: number, transaction: TransactionClientContract) {
		if (transaction.dialect.name === 'sqlite3') {
			await transaction
				.from('users')
				.whereRaw('1 = 0')
				.update({ auth_version: transaction.raw('auth_version') });
		}

		return User.query({ client: transaction }).where('id', userId).forUpdate().first();
	}

	private resetTokens(userId: number, transaction: TransactionClientContract) {
		return Token.query({ client: transaction }).where('userId', userId).where('type', TokenType.PasswordReset);
	}
}

export default PasswordResetService;
