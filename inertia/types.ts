import type InertiaMiddleware from '#middleware/inertia_middleware';
import type { JSONDataTypes } from '@adonisjs/core/types/transformers';
import type { InferFlashData } from '@adonisjs/inertia/types';
import type { PropsWithChildren } from 'react';

import type { Data } from '#generated/data';

export type InertiaProps<T extends JSONDataTypes = {}> = PropsWithChildren<Data.SharedProps & T>;

export type FormErrors = Record<string, string | undefined>;

declare module '@inertiajs/core' {
	interface InertiaConfig {
		sharedPageProps: Data.SharedProps;
		flashDataType: InferFlashData<InertiaMiddleware>;
	}
}
