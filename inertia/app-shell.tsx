import { TuyauProvider } from '@adonisjs/inertia/react';
import { ModalStackProvider } from 'adonis-inertia-modal/react';
import type { ReactNode } from 'react';

import { client } from '~/client';

export function AppRoot({ children }: { children: ReactNode }) {
	return (
		<TuyauProvider client={client}>
			<ModalStackProvider>{children}</ModalStackProvider>
		</TuyauProvider>
	);
}
