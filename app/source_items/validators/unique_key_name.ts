import vine from '@vinejs/vine';
import type { FieldContext } from '@vinejs/vine/types';

import KeyMetadata from '../models/key_metadata.ts';

async function checkKeyNameUnique(value: unknown, _options: undefined, field: FieldContext) {
	if (typeof value !== 'string') return;

	const meta = field.meta as { projectId: number; ignoreSourceItemId?: number };
	const namespace = (field.parent.namespace as string | undefined)?.trim() ?? '';

	const query = KeyMetadata.query()
		.where('projectId', meta.projectId)
		.andWhere('namespace', namespace)
		.andWhere('keyName', value);

	if (meta.ignoreSourceItemId) {
		query.andWhereNot('sourceItemId', meta.ignoreSourceItemId);
	}

	const existingKey = await query.first();

	if (existingKey) {
		field.report('A key with this name already exists in this namespace.', 'unique', field);
	}
}

export const uniqueKeyNameRule = vine.createRule(checkKeyNameUnique);
