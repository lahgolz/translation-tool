import { createContext, useContext } from 'react';

export type Theme = 'light' | 'dark' | 'system';

export type ThemeProviderState = {
	theme: Theme;
	setTheme: (theme: Theme) => void;
};

declare global {
	var appTheme: {
		getPreference: () => Theme;
		setPreference: (theme: Theme) => void;
		subscribe: (notify: () => void) => () => void;
	};
}

export function getThemeSnapshot(): Theme {
	return globalThis.appTheme.getPreference();
}

export function subscribeToTheme(callback: () => void) {
	return globalThis.appTheme.subscribe(callback);
}

export function getThemeServerSnapshot(): Theme {
	return 'system';
}

export function setTheme(theme: Theme) {
	globalThis.appTheme.setPreference(theme);
}

export const ThemeProviderContext = createContext<ThemeProviderState | undefined>(undefined);

export function useTheme() {
	const context = useContext(ThemeProviderContext);

	if (!context) {
		throw new Error('useTheme must be used within a ThemeProvider');
	}

	return context;
}
