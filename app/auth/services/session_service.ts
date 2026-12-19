import { errors } from '@adonisjs/auth';
import type { HttpContext } from '@adonisjs/core/http';
import limiter from '@adonisjs/limiter/services/main';

import { normalizeAccountEmail } from '#users/lib/account_email';
import User, { INITIAL_AUTH_VERSION } from '#users/models/user';

const MAX_LOGIN_ATTEMPTS = 5;
const AUTH_VERSION_KEY = 'authVersion';

type LoginFlow = 'login' | 'invitation_login';
type SessionContext = Pick<HttpContext, 'auth' | 'session'>;

export type LoginResult =
	| { status: 'success'; user: User }
	| { status: 'limited'; availableIn: number }
	| { status: 'invalid' };

export class SessionService {
	async authenticate({
		flow,
		email,
		password,
		ip,
	}: {
		flow: LoginFlow;
		email: string;
		password: string;
		ip: string;
	}): Promise<LoginResult> {
		const loginLimiter = limiter.use({ requests: MAX_LOGIN_ATTEMPTS, duration: '1 min', blockDuration: '20 mins' });
		const canonicalEmail = normalizeAccountEmail(email);
		const key = `${flow}_${ip}_${canonicalEmail}`;

		try {
			const [limitError, user] = await loginLimiter.penalize(key, async () =>
				User.verifyCredentials(canonicalEmail, password),
			);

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

	async establish({ auth, session }: SessionContext, user: User) {
		await auth.use('web').login(user);
		session.put(AUTH_VERSION_KEY, user.authVersion);
	}

	async check({ auth, session }: SessionContext) {
		await auth.check();

		const user = auth.user;

		if (!user) {
			return;
		}

		const sessionVersion = session.get(AUTH_VERSION_KEY);

		if (sessionVersion === undefined && user.authVersion === INITIAL_AUTH_VERSION) {
			session.put(AUTH_VERSION_KEY, INITIAL_AUTH_VERSION);
		} else if (sessionVersion !== user.authVersion) {
			await auth.use('web').logout();
		}
	}
}

export default SessionService;
