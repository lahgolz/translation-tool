import { resolvePageComponent } from '@adonisjs/inertia/helpers';
import { TuyauProvider } from '@adonisjs/inertia/react';
import { createInertiaApp, type ResolvedComponent } from '@inertiajs/react';
import { ModalStackProvider } from 'adonis-inertia-modal/react';
import type { ReactElement } from 'react';
import { hydrateRoot } from 'react-dom/client';

import type { Data } from '#generated/data';

import { ThemeProvider } from '~/components/shared/theme-provider';
import Layout from '~/layouts/default';

import { client } from './client';

import 'adonis-inertia-modal/styles.css';
import './css/app.css';

const appName: string = import.meta.env.VITE_APP_NAME ?? 'AdonisJS';

void createInertiaApp({
	title: (title) => (title ? `${title} - ${appName}` : appName),
	resolve: async (name) => {
		const module = await resolvePageComponent<{ default: ResolvedComponent }>(
			`./pages/${name}.tsx`,
			import.meta.glob<{ default: ResolvedComponent }>('./pages/**/*.tsx'),
			(page: ReactElement<Data.SharedProps>) => <Layout>{page}</Layout>,
		);

		return module.default;
	},
	setup({ el: element, App, props }) {
		hydrateRoot(
			element,
			<TuyauProvider client={client}>
				<ModalStackProvider>
					<ThemeProvider>
						<App {...props} />
					</ThemeProvider>
				</ModalStackProvider>
			</TuyauProvider>,
		);
	},
	progress: {
		color: '#4B5563',
	},
});
