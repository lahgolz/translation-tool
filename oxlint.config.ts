import { configs as sonarjsConfigs } from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import { readFileSync } from 'node:fs';
import { defineConfig, type DummyRuleMap } from 'oxlint';

const schemaPath = new URL('configuration_schema.json', import.meta.resolve('oxlint/package.json'));
const nativeRules: Record<string, unknown> = JSON.parse(readFileSync(schemaPath, 'utf8')).definitions.DummyRuleMap
	.properties;
const plugins = [
	'eslint',
	'typescript',
	'unicorn',
	'react',
	'oxc',
	'import',
	'jsdoc',
	'jsx-a11y',
	'node',
	'promise',
] as const;

function preferNativeRules({
	rules,
	sourcePlugin,
	nativePlugin,
	jsPlugin,
}: {
	rules: DummyRuleMap | undefined;
	sourcePlugin: string;
	nativePlugin: string;
	jsPlugin: string;
}) {
	return Object.fromEntries(
		Object.entries(rules ?? {})
			.filter(([name]) => name.startsWith(`${sourcePlugin}/`))
			.map(([name, level]) => {
				const rule = name.slice(sourcePlugin.length + 1);
				const nativeName = `${nativePlugin}/${rule}`;

				return [Object.hasOwn(nativeRules, nativeName) ? nativeName : `${jsPlugin}/${rule}`, level];
			}),
	);
}

const nativeUnicornDefaults = Object.fromEntries(
	Object.keys(nativeRules)
		.filter((name) => name.startsWith('unicorn/'))
		.map((name) => [name, 'off']),
);
const unicornRules = preferNativeRules({
	rules: unicorn.configs.recommended.rules,
	sourcePlugin: 'unicorn',
	nativePlugin: 'unicorn',
	jsPlugin: 'unicorn-js',
});

export default defineConfig({
	ignorePatterns: [
		'*.min.*',
		'*.d.ts',
		'CHANGELOG.md',
		'LICENSE*',
		'output/**',
		'coverage/**',
		'temp/**',
		'.yalc/**',
		'pnpm-lock.yaml',
		'yarn.lock',
		'package-lock.json',
		'node_modules',
		'build',
		'dist',
		'database/schema.ts',
		'routeTree.gen.ts',
		'public/assets/**',
		'__snapshots__/**',
		'resources/**',
		'.adonisjs/**',
		'inertia/components/ui/**',
	],
	plugins: [...plugins],
	jsPlugins: [
		'eslint-plugin-sonarjs',
		{ name: 'unicorn-js', specifier: 'eslint-plugin-unicorn' },
		'@adonisjs/eslint-plugin',
	],
	settings: {
		...sonarjsConfigs.recommended.settings,
		react: {
			version: '19.3.1',
		},
	},
	categories: {
		correctness: 'error',
		suspicious: 'error',
		perf: 'error',
		restriction: 'error',
		nursery: 'error',
	},
	options: {
		typeAware: true,
	},
	env: {
		builtin: true,
		es2026: true,
		node: true,
		browser: true,
	},
	rules: {
		'max-params': 'error',
		...sonarjsConfigs.recommended.rules,
		...nativeUnicornDefaults,
		...unicornRules,
		'sonarjs/no-nested-conditional': 'off',
		'sonarjs/prefer-regexp-exec': 'off',
		'no-async-await': 'off',
		'no-optional-chaining': 'off',
		'no-rest-spread-properties': 'off',
		'class-methods-use-this': 'off',
		'no-await-in-loop': 'off',
		'no-undefined': 'off',
		'no-void': 'off',
		'typescript/explicit-function-return-type': 'off',
		'typescript/explicit-module-boundary-types': 'off',
		'typescript/no-empty-object-type': 'off',
		'typescript/no-unsafe-type-assertion': 'off',
		'typescript/explicit-member-accessibility': [
			'error',
			{
				accessibility: 'no-public',
			},
		],
		'import/no-unassigned-import': 'off',
		'import/no-duplicates': ['error', { preferInline: true }],
		'import/unambiguous': 'off',
		'import/no-default-export': 'off',
		'node/no-process-env': 'off',
		'node/no-top-level-await': 'off',
		'unicorn/no-useless-undefined': [
			'error',
			{
				checkArguments: false,
			},
		],
		'unicorn/consistent-function-scoping': [
			'error',
			{
				checkArrowFunctions: false,
			},
		],
		'unicorn/no-null': 'off',
		'unicorn/number-literal-case': 'off',
		'unicorn-js/number-literal-case': ['error', { hexadecimalValue: 'lowercase' }],
		'no-magic-numbers': [
			'warn',
			{ ignore: [-1, 0, 1], detectObjects: true, ignoreArrayIndexes: true, ignoreDefaultValues: true },
		],
		'import/no-relative-parent-imports': 'off',
		'unicorn-js/prefer-smaller-scope': [
			'error',
			{
				checkTypeAliases: false,
			},
		],
		'unicorn-js/consistent-class-member-order': [
			'error',
			{
				order: [
					'static-field',
					'static-block',
					'static-method',
					'private-field',
					'public-field',
					'constructor',
					'public-method',
					'private-method',
				],
			},
		],
		'unicorn-js/name-replacements': [
			'warn',
			{
				checkFilenames: false,

				replacements: {
					props: false,
					params: false,
					ref: false,
					src: false,
				},
			},
		],
		'unicorn-js/no-asterisk-prefix-in-documentation-comments': 'off',
		'@typescript-eslint/no-floating-promises': [
			'error',
			{
				allowForKnownSafePromises: [
					{
						from: 'package',
						package: '@adonisjs/lucid',
						name: [
							'ExcutableQueryBuilderContract',
							'ModelQueryBuilderContract',
							'DatabaseQueryBuilderContract',
							'InsertQueryBuilderContract',
							'RawQueryBuilderContract',
							'ChainableContract',
							'RelationQueryBuilderContract',
							'RelationSubQueryBuilderContract',
							'HasManyQueryBuilderContract',
							'HasManyThroughQueryBuilderContract',
							'ManyToManyQueryBuilderContract',
							'ManyToManySubQueryBuilderContract',
						],
					},
				],
			},
		],
		'react/forbid-component-props': 'off',
		'react/jsx-filename-extension': 'off',
		'react/jsx-no-literals': 'off',
		'react/react-in-jsx-scope': 'off',
		'react/rules-of-hooks': 'error',
		'@adonisjs/prefer-lazy-controller-import': 'error',
		'@adonisjs/prefer-lazy-listener-import': 'error',
		'@adonisjs/prefer-adonisjs-inertia-link': 'error',
		'@adonisjs/prefer-adonisjs-inertia-form': 'error',
		'@adonisjs/no-backend-import-in-frontend': ['error', { allowed: ['#generated/registry'] }],
		'unicorn/filename-case': 'off',
		'unicorn-js/filename-case': ['error', { case: 'snakeCase' }],
	},
	overrides: [
		{
			files: ['inertia/**/*.{ts,tsx}'],
			rules: {
				'unicorn-js/filename-case': ['error', { case: 'kebabCase' }],
			},
		},
		{
			files: [
				'adonisrc.ts',
				'config/**/*.ts',
				'**/database/{migrations,seeders}/**/*.ts',
				'**/validators/**/*.ts',
				'**/tests/**/*.ts',
			],
			rules: { 'no-magic-numbers': 'off' },
		},
		{
			files: ['app/*/models/*.ts'],
			rules: { 'import/no-cycle': 'off' },
		},
		{
			files: ['app/*/tests/browser/**/*.spec.ts'],
			rules: {
				'typescript/unbound-method': 'off',
			},
		},
	],
});
