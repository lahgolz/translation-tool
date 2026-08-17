import { defineConfig } from '@adonisjs/shield';

import env from '#start/env';

const s3Endpoint = env.get('S3_ENDPOINT');

const shieldConfig = defineConfig({
	/**
	 * Configure CSP policies for your app. Refer documentation
	 * to learn more.
	 *
	 * Report-only for now: this reports violations without blocking anything, so it can be
	 * monitored for false positives before switching `reportOnly` to false to enforce it.
	 */
	csp: {
		/**
		 * Enable the Content-Security-Policy header.
		 */
		enabled: true,

		/**
		 * Per-resource CSP directives.
		 */
		directives: {
			defaultSrc: ["'self'"],
			scriptSrc: ["'self'", '@nonce'],
			styleSrc: ["'self'", "'unsafe-inline'"],
			imgSrc: ["'self'", 'data:', 'https:', ...(s3Endpoint ? [s3Endpoint] : [])],
			fontSrc: ["'self'"],
			connectSrc: ["'self'", ...(s3Endpoint ? [s3Endpoint] : [])],
			objectSrc: ["'none'"],
			baseUri: ["'self'"],
			frameAncestors: ["'none'"],
		},

		/**
		 * Report violations without blocking resources.
		 */
		reportOnly: true,
	},

	/**
	 * Configure CSRF protection options. Refer documentation
	 * to learn more.
	 */
	csrf: {
		/**
		 * Enable CSRF token verification for state-changing requests.
		 */
		enabled: true,

		/**
		 * Route patterns to exclude from CSRF checks.
		 * Useful for external webhooks or API endpoints.
		 */
		exceptRoutes: [],

		/**
		 * Expose an encrypted XSRF-TOKEN cookie for frontend HTTP clients.
		 */
		enableXsrfCookie: true,

		/**
		 * HTTP methods protected by CSRF validation.
		 */
		methods: ['POST', 'PUT', 'PATCH', 'DELETE'],
	},

	/**
	 * Control how your website should be embedded inside
	 * iframes.
	 */
	xFrame: {
		/**
		 * Enable the X-Frame-Options header.
		 */
		enabled: true,

		/**
		 * Block all framing attempts. Default value is DENY.
		 */
		action: 'DENY',
	},

	/**
	 * Force browser to always use HTTPS.
	 */
	hsts: {
		/**
		 * Enable the Strict-Transport-Security header.
		 */
		enabled: true,

		/**
		 * HSTS policy duration remembered by browsers.
		 */
		maxAge: '180 days',
	},

	/**
	 * Disable browsers from sniffing content types and rely only
	 * on the response content-type header.
	 */
	contentTypeSniffing: {
		/**
		 * Enable X-Content-Type-Options: nosniff.
		 */
		enabled: true,
	},
});

export default shieldConfig;
