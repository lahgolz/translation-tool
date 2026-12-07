import { errors } from '@adonisjs/auth';
import limiter from '@adonisjs/limiter/services/main';

import User from '#users/models/user';

const MAX_LOGIN_ATTEMPTS = 5;

export type LoginResult =
	| { status: 'success'; user: User }
	| { status: 'limited'; availableIn: number }
	| { status: 'invalid' };

export class SessionService {
	async authenticate(email: string, password: string, ip: string): Promise<LoginResult> {
		const loginLimiter = limiter.use({ requests: MAX_LOGIN_ATTEMPTS, duration: '1 min', blockDuration: '20 mins' });
		const key = `login_${ip}_${email}`;

		try {
			const [limitError, user] = await loginLimiter.penalize(key, async () => User.verifyCredentials(email, password));

			if (limitError) {
				return { status: 'limited', availableIn: limitError.response.availableIn };
			}

			return { status: 'success', user };
		} catch (error) {
			if (error instanceof errors.E_INVALID_CREDENTIALS) {
				return { status: 'invalid' };
			}

			throw error;
		}
	}
}

export default SessionService;
