import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark' | 'system';

declare global {
	var appTheme: {
		getPreference: () => Theme;
		setPreference: (theme: Theme) => void;
		subscribe: (notify: () => void) => () => void;
	};
}

function getThemeSnapshot(): Theme {
	return globalThis.appTheme.getPreference();
}

function subscribeToTheme(callback: () => void) {
	return globalThis.appTheme.subscribe(callback);
}

function getThemeServerSnapshot(): Theme {
	return 'system';
}

function setTheme(theme: Theme) {
	globalThis.appTheme.setPreference(theme);
}

export function useTheme() {
	const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getThemeServerSnapshot);

	return { theme, setTheme };
}
