import CreateKeyAction, { type CreateKeyActionInput } from '#source_items/actions/create_key_action';
import type SourceItem from '#source_items/models/source_item';
import type { CreateKeyInput } from '#source_items/services/source_item_service';
import type SourceItemService from '#source_items/services/source_item_service';
import { test } from '@japa/runner';

import type Project from '#projects/models/project';
import type User from '#users/models/user';

const project = { id: 7 } as Project;
const actor = { id: 3 } as User;
const sourceItem = { id: 21 } as SourceItem;

test.group('CreateKeyAction', () => {
	test('normalizes optional metadata before delegating to the service', async ({ assert }) => {
		let receivedData: CreateKeyInput | null = null;
		const action = new CreateKeyAction({
			createKey: async (_project: Project, data: CreateKeyInput, _actor: User) => {
				receivedData = data;
				return sourceItem;
			},
		} as unknown as SourceItemService);
		const input: CreateKeyActionInput = {
			keyName: 'auth.title',
			namespace: null,
			sourceText: 'Sign in',
			description: 'Login title',
			tags: ' auth, , heading ',
			characterLimit: 40,
		};

		const result = await action.handle(project, input, actor);

		assert.equal(result, sourceItem);
		assert.deepEqual(receivedData, {
			keyName: 'auth.title',
			namespace: undefined,
			sourceText: 'Sign in',
			description: 'Login title',
			tags: ['auth', 'heading'],
			characterLimit: 40,
		});
	});

	test('defaults missing tags to an empty array', async ({ assert }) => {
		let receivedTags: string[] | undefined;
		const action = new CreateKeyAction({
			createKey: async (_project: Project, data: CreateKeyInput, _actor: User) => {
				receivedTags = data.tags;
				return sourceItem;
			},
		} as unknown as SourceItemService);

		await action.handle(project, { keyName: 'auth.title', sourceText: 'Sign in' }, actor);

		assert.deepEqual(receivedTags, []);
	});
});
