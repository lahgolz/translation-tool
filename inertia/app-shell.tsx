import { TuyauProvider } from '@adonisjs/inertia/react';
import { ModalStackProvider } from 'adonis-inertia-modal/react';
import type { ReactNode } from 'react';

import { client } from '~/client';
import { ThemeProvider } from '~/components/shared/theme-provider';

export function AppRoot({ children }: { children: ReactNode }) {
	return (
		<TuyauProvider client={client}>
			<ModalStackProvider>
				<ThemeProvider>{children}</ThemeProvider>
			</ModalStackProvider>
		</TuyauProvider>
	);
}
