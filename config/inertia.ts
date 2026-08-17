import { defineConfig } from '@adonisjs/inertia';

const inertiaConfig = defineConfig({
	/**
	 * Encrypt page props stored in the browser history so protected data isn't
	 * left in plaintext `window.history.state` after logout.
	 */
	encryptHistory: true,

	/**
	 * Server-side rendering options.
	 */
	ssr: {
		/**
		 * Toggle SSR mode for Inertia pages.
		 */
		enabled: true,

		/**
		 * Entry file used by the SSR server build.
		 */
		entrypoint: 'inertia/ssr.tsx',
	},
});

export default inertiaConfig;
