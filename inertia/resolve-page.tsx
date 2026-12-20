import { resolvePageComponent } from '@adonisjs/inertia/helpers';
import type { ResolvedComponent } from '@inertiajs/react';
import type { ReactElement } from 'react';

import type { Data } from '#generated/data';

import Layout from '~/layouts/default';

export type PageModule = { default: ResolvedComponent };

export function createPageResolver(pages: Record<string, PageModule | (() => Promise<PageModule>)>) {
	return async (name: string) => {
		const module = await resolvePageComponent(`./pages/${name}.tsx`, pages, (page: ReactElement<Data.SharedProps>) => (
			<Layout>{page}</Layout>
		));

		return module.default;
	};
}
