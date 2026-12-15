import type { JSONDataTypes } from '@adonisjs/core/types/transformers';
import type { PropsWithChildren } from 'react';

import type { Data } from '#generated/data';

export type InertiaProps<T extends JSONDataTypes = {}> = PropsWithChildren<Data.SharedProps & T>;

export type FormErrors = Record<string, string | undefined>;

declare module '@inertiajs/core' {
	interface InertiaConfig {
		sharedPageProps: Data.SharedProps;
		flashDataType: Data.FlashMessages;
	}
}
