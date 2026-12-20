import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { TranslationFactory } from '#database/factories/translation_factory';
import { UserFactory } from '#database/factories/user_factory';
import { createUserWithGrants } from '#test-helpers/grants';
import { createFRTranslation } from '#test-helpers/translations';

import { keyIdentity } from '../../lib/key_identity.ts';
import { encodeEditorKeyPosition } from '../../lib/key_order.ts';
import { TRANSLATION_STATES } from '../../lib/types.ts';
import { SourceItemService } from '../../services/source_item_service.ts';

const sourceItems = await app.container.make(SourceItemService);

type Listing = {
	keys: {
		context: string;
		data: { id: number; keyName: string }[];
		total: number;
		nextPosition: { namespace: string; keyName: string } | null;
	};
	filterOptions: { namespaces: string[]; tags: string[] };
};

async function setup() {
	const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

	await project.related('languages').createMany(['en', 'fr', 'es'].map((languageCode) => ({ languageCode })));

	const user = await createUserWithGrants(['project.view'], project);

	return { project, user, path: `/projects/${project.id}/translations` };
}

test.group('Editor search and filters', () => {
	test('searches current key names, descriptions, source and selected target text literally', async ({
		client,
		assert,
	}) => {
		const { project, user, path } = await setup();
		const items = await sourceItems.createKeys({
			project,
			actor: user,
			inputs: [
				{ keyName: 'Needle.key', sourceText: 'Other' },
				{ keyName: 'source', sourceText: 'A needle in text' },
				{ keyName: 'description', sourceText: 'Other', description: 'NEEDLE context' },
				{ keyName: 'target', sourceText: 'Other' },
				{ keyName: 'disabled', sourceText: 'Other' },
				{ keyName: 'literal', sourceText: '100%_! done' },
			],
		});
		const target = items.get(keyIdentity('', 'target'));
		const disabled = items.get(keyIdentity('', 'disabled'));

		assert.exists(target);
		assert.exists(disabled);

		if (!target || !disabled) {
			throw new Error('Missing fixture');
		}

		await createFRTranslation(target, { text: 'Needle in French' });
		await TranslationFactory.merge({
			sourceItemId: disabled.id,
			languageCode: 'de',
			text: 'Needle in German',
			state: 'translated',
		}).create();

		const response = await client.get(path).qs({ q: '  NEEDLE ', languages: 'fr' }).loginAs(user).withInertia();

		response.assertStatus(200);

		const { keys } = response.body().props as Listing;

		assert.sameMembers(
			keys.data.map((key) => key.keyName),
			['Needle.key', 'source', 'description', 'target'],
		);
		assert.equal(keys.total, 4);

		const spanish = await client.get(path).qs({ q: 'needle', languages: 'es' }).loginAs(user).withInertia();

		assert.sameMembers(
			(spanish.body().props as Listing).keys.data.map((key) => key.keyName),
			['Needle.key', 'source', 'description'],
		);

		const literal = await client.get(path).qs({ q: '%_!' }).loginAs(user).withInertia();

		assert.deepEqual(
			(literal.body().props as Listing).keys.data.map((key) => key.keyName),
			['literal'],
		);
	});

	test('matches translation states including missing targets and requires target text and state on the same language', async ({
		client,
		assert,
	}) => {
		const { project, user, path } = await setup();

		for (const state of TRANSLATION_STATES) {
			const key = await sourceItems.createKey({
				project,
				actor: user,
				data: { keyName: state, sourceText: 'Shared source' },
			});

			await createFRTranslation(key, { state, text: state === 'untranslated' ? '' : 'French term' });

			if (state === 'reviewed') {
				await TranslationFactory.merge({
					sourceItemId: key.id,
					languageCode: 'es',
					state: 'translated',
					text: 'Spanish term',
				}).create();
			}
		}

		await sourceItems.createKey({ project, actor: user, data: { keyName: 'missing', sourceText: 'Shared source' } });

		for (const state of TRANSLATION_STATES) {
			const response = await client
				.get(path)
				.qs({ translationState: state, languages: 'fr' })
				.loginAs(user)
				.withInertia();

			response.assertStatus(200);
			assert.sameMembers(
				(response.body().props as Listing).keys.data.map((key) => key.keyName),
				state === 'untranslated' ? ['missing', 'untranslated'] : [state],
			);
		}

		const mismatch = await client
			.get(path)
			.qs({ q: 'Spanish term', translationState: 'reviewed', languages: 'fr,es' })
			.loginAs(user)
			.withInertia();

		assert.equal((mismatch.body().props as Listing).keys.total, 0);

		const matching = await client
			.get(path)
			.qs({ q: 'Shared source', translationState: 'reviewed', languages: 'fr,es' })
			.loginAs(user)
			.withInertia();

		assert.deepEqual(
			(matching.body().props as Listing).keys.data.map((key) => key.keyName),
			['reviewed'],
		);

		const sourceOnly = await client
			.get(path)
			.qs({ translationState: 'translated', languages: 'en' })
			.loginAs(user)
			.withInertia();

		assert.equal((sourceOnly.body().props as Listing).keys.total, 0);
	});

	test('combines exact namespace and tag filters with lifecycle and project isolation', async ({ client, assert }) => {
		const { project, user, path } = await setup();
		const other = await ProjectFactory.create();

		await sourceItems.createKey({
			project: other,
			actor: user,
			data: { keyName: 'other', namespace: 'private', tags: 'private', sourceText: 'Needle' },
		});
		await sourceItems.createKeys({
			project,
			actor: user,
			inputs: [
				{ keyName: 'match', namespace: 'auth', tags: 'mobile, legal', sourceText: 'Needle' },
				{ keyName: 'partial-tag', namespace: 'auth', tags: 'mobile, legalese', sourceText: 'Needle' },
				{ keyName: 'root', tags: 'mobile, legal', sourceText: 'Needle' },
				{ keyName: 'other-text', namespace: 'auth', tags: 'mobile, legal', sourceText: 'Other' },
			],
		});

		const archived = await sourceItems.createKey({
			project,
			actor: user,
			data: { keyName: 'archived', namespace: 'archive', tags: 'archived-only', sourceText: 'Needle' },
		});

		await sourceItems.archiveKey({ sourceItem: archived, actor: user, reason: 'Archived' });

		const trashed = await sourceItems.createKey({
			project,
			actor: user,
			data: { keyName: 'trashed', sourceText: 'Needle', tags: 'trash-only' },
		});

		await sourceItems.trashKey(trashed, user);

		const response = await client
			.get(path)
			.qs({ q: 'needle', namespace: 'auth', tags: ' mobile,legal,mobile ' })
			.loginAs(user)
			.withInertia();

		response.assertStatus(200);

		const props = response.body().props as Listing;

		assert.deepEqual(
			props.keys.data.map((key) => key.keyName),
			['match'],
		);
		assert.deepEqual(props.filterOptions, { namespaces: ['', 'auth'], tags: ['legal', 'legalese', 'mobile'] });

		const root = await client.get(`${path}?namespace=&q=needle`).loginAs(user).withInertia();

		assert.deepEqual(
			(root.body().props as Listing).keys.data.map((key) => key.keyName),
			['root'],
		);

		const archive = await client.get(path).qs({ q: 'needle', state: 'archived' }).loginAs(user).withInertia();

		assert.deepEqual(
			(archive.body().props as Listing).keys.data.map((key) => key.keyName),
			['archived'],
		);

		const trash = await client.get(path).qs({ q: 'needle', state: 'trashed' }).loginAs(user).withInertia();

		assert.deepEqual(
			(trash.body().props as Listing).keys.data.map((key) => key.keyName),
			['trashed'],
		);

		const outsider = await UserFactory.create();
		const denied = await client.get(path).qs({ q: 'needle', state: 'archived' }).loginAs(outsider).redirects(0);

		denied.assertHeader('location', `/projects/${project.id}?q=needle&state=archived`);
	});

	test('rejects invalid translation states and oversized search input', async ({ client }) => {
		const { user, path } = await setup();
		const invalidState = await client
			.get(path)
			.qs({ translationState: 'active' })
			.loginAs(user)
			.header('accept', 'application/json');

		invalidState.assertStatus(422);

		const oversized = await client
			.get(path)
			.qs({ q: 'a'.repeat(501) })
			.loginAs(user)
			.header('accept', 'application/json');

		oversized.assertStatus(422);
	});

	test('paginates matching keys and rejects a cursor from a different filter context', async ({ client, assert }) => {
		const { project, user, path } = await setup();

		await sourceItems.createKeys({
			project,
			actor: user,
			inputs: Array.from({ length: 60 }, (_, index) => ({
				keyName: `key.${String(index).padStart(3, '0')}`,
				sourceText: index % 10 === 0 ? 'Other' : 'Match',
			})),
		});

		const first = await client.get(path).qs({ q: 'match' }).loginAs(user).withInertia();
		const window = (first.body().props as Listing).keys;

		assert.lengthOf(window.data, 50);
		assert.equal(window.total, 54);
		assert.isNotNull(window.nextPosition);

		if (!window.nextPosition) {
			throw new Error('Missing cursor');
		}

		const before = encodeEditorKeyPosition(window.nextPosition);
		const next = await client
			.get(path)
			.qs({ q: 'match', before, editorContext: window.context })
			.loginAs(user)
			.withInertia()
			.header('X-Inertia-Partial-Component', 'projects/translations/index')
			.header('X-Inertia-Partial-Data', 'keys');
		const after = (next.body().props as Listing).keys;

		assert.lengthOf(after.data, 4);
		assert.lengthOf(new Set([...window.data, ...after.data].map((key) => key.id)), 54);
		assert.isNull(after.nextPosition);

		const stale = await client
			.get(path)
			.qs({ q: 'other', before, editorContext: window.context })
			.loginAs(user)
			.withInertia()
			.header('X-Inertia-Partial-Component', 'projects/translations/index')
			.header('X-Inertia-Partial-Data', 'keys');

		assert.isEmpty((stale.body().props as Listing).keys.data);
	});
});
