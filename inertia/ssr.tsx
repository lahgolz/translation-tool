import type { Page, SharedPageProps } from '@inertiajs/core';
import { createInertiaApp } from '@inertiajs/react';
import ReactDOMServer from 'react-dom/server';

import { AppRoot } from './app-shell';
import { createPageResolver, type PageModule } from './resolve-page';

export default async function render(page: Page<SharedPageProps>) {
	return createInertiaApp({
		page,
		render: ReactDOMServer.renderToString,
		resolve: createPageResolver(import.meta.glob<PageModule>('./pages/**/*.tsx', { eager: true })),
		setup: ({ App, props }) => (
			<AppRoot>
				<App {...props} />
			</AppRoot>
		),
	});
}
