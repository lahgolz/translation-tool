// oxlint-disable unbound-method

import { test } from '@japa/runner';

import { createTestUser } from '#test-helpers/users';

test.group('Theme (browser)', () => {
	test('applies explicit and system preferences before hydration', async ({ assert, browserContext, route }) => {
		await browserContext.route('**/*', async (request) =>
			request.request().resourceType() === 'script' ? request.abort() : request.continue(),
		);

		const cases = [
			{ preference: 'light', colorScheme: 'dark', dark: false },
			{ preference: 'dark', colorScheme: 'light', dark: true },
			{ preference: null, colorScheme: 'dark', dark: true },
			{ preference: 'system', colorScheme: 'dark', dark: true },
			{ preference: 'invalid', colorScheme: 'dark', dark: true },
			{ preference: 'invalid', colorScheme: 'light', dark: false },
		] as const;

		for (const { preference, colorScheme, dark } of cases) {
			const page = await browserContext.newPage();

			await page.emulateMedia({ colorScheme });
			await page.addInitScript((stored) => {
				if (stored === null) {
					localStorage.removeItem('theme');
				} else {
					localStorage.setItem('theme', stored);
				}
			}, preference);
			await page.goto(route('session.create'));

			const classes = await page.locator('html').getAttribute('class');

			assert.equal(classes?.split(/\s+/).includes('dark') ?? false, dark, `Theme ${preference} on ${colorScheme}`);

			await page.close();
		}
	});

	test('persists menu choices across reload and follows live system changes', async ({
		visit,
		route,
		browserContext,
	}) => {
		await visit(route('home'));
		await browserContext.loginAs(await createTestUser());

		const page = await visit(route('projects.index'));

		await page.emulateMedia({ colorScheme: 'dark' });
		await page.locator('html.dark').waitFor({ state: 'attached' });

		const menu = page.getByRole('button', { name: 'Open user menu' });

		await menu.click();
		await page.getByRole('menuitemradio', { name: 'Light' }).click();
		await page.locator('html:not(.dark)').waitFor({ state: 'attached' });

		await page.reload({ waitUntil: 'networkidle' });
		await page.locator('html:not(.dark)').waitFor({ state: 'attached' });
		await menu.click();
		await page.getByRole('menuitemradio', { name: 'System' }).click();
		await page.locator('html.dark').waitFor({ state: 'attached' });

		await page.emulateMedia({ colorScheme: 'light' });
		await page.locator('html:not(.dark)').waitFor({ state: 'attached' });
	});

	test('keeps theme choices usable when storage is unavailable', async ({ visit, route, browserContext }) => {
		await visit(route('home'));
		await browserContext.loginAs(await createTestUser());

		const page = await browserContext.newPage();

		await page.emulateMedia({ colorScheme: 'dark' });
		await page.addInitScript(
			"Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('Storage unavailable'); } })",
		);
		await page.goto(route('projects.index'), { waitUntil: 'networkidle' });
		await page.locator('html.dark').waitFor({ state: 'attached' });

		await page.getByRole('button', { name: 'Open user menu' }).click();
		await page.getByRole('menuitemradio', { name: 'Light' }).click();
		await page.locator('html:not(.dark)').waitFor({ state: 'attached' });

		await page.reload({ waitUntil: 'networkidle' });
		await page.locator('html.dark').waitFor({ state: 'attached' });
	});
});
