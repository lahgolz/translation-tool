import { type ReactNode, useMemo, useSyncExternalStore } from 'react';

import {
	getThemeServerSnapshot,
	getThemeSnapshot,
	setTheme,
	subscribeToTheme,
	ThemeProviderContext,
} from '~/lib/theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
	const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getThemeServerSnapshot);
	const value = useMemo(() => ({ theme, setTheme }), [theme]);

	return <ThemeProviderContext.Provider value={value}>{children}</ThemeProviderContext.Provider>;
}
