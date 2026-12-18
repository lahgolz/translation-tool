import { createInertiaApp } from '@inertiajs/react';
import { hydrateRoot } from 'react-dom/client';

import { AppRoot } from './app-shell';
import { createPageResolver, type PageModule } from './resolve-page';

import 'adonis-inertia-modal/styles.css';
import './css/app.css';

const appName: string = import.meta.env.VITE_APP_NAME ?? 'AdonisJS';

void createInertiaApp({
	title: (title) => (title ? `${title} - ${appName}` : appName),
	resolve: createPageResolver(import.meta.glob<PageModule>('./pages/**/*.tsx')),
	setup({ el: element, App, props }) {
		hydrateRoot(
			element,
			<AppRoot>
				<App {...props} />
			</AppRoot>,
		);
	},
	progress: {
		color: '#4B5563',
	},
});
