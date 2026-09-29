import User from '#users/models/user';

export const TEST_USER_PASSWORD = 'secret123';

export async function createTestUser(email = 'test@example.com') {
	return User.create({ email, password: TEST_USER_PASSWORD });
}
