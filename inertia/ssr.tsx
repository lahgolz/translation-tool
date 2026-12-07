import { resolvePageComponent } from '@adonisjs/inertia/helpers';
import { TuyauProvider } from '@adonisjs/inertia/react';
import { createInertiaApp, type ResolvedComponent } from '@inertiajs/react';
import { ModalStackProvider } from 'adonis-inertia-modal/react';
import type { ReactElement } from 'react';
import ReactDOMServer from 'react-dom/server';

import type { Data } from '#generated/data';

import { client } from '~/client';
import { ThemeProvider } from '~/components/shared/theme-provider';
import Layout from '~/layouts/default';

// oxlint-disable-next-line typescript/no-explicit-any
export default async function render(page: any) {
	return createInertiaApp({
		page,
		render: ReactDOMServer.renderToString,
		resolve: async (name) => {
			const module = await resolvePageComponent<{ default: ResolvedComponent }>(
				`./pages/${name}.tsx`,
				import.meta.glob<{ default: ResolvedComponent }>('./pages/**/*.tsx', { eager: true }),
				(resolvedPage: ReactElement<Data.SharedProps>) => <Layout>{resolvedPage}</Layout>,
			);

			return module.default;
		},
		setup: ({ App, props }) => {
			return (
				<TuyauProvider client={client}>
					<ModalStackProvider>
						<ThemeProvider>
							<App {...props} />
						</ThemeProvider>
					</ModalStackProvider>
				</TuyauProvider>
			);
		},
	});
}
