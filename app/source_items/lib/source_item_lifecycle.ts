import { Exception } from '@adonisjs/core/exceptions';

const HTTP_CONFLICT = 409;

export function canEditSourceItem(state: string) {
	return state === 'active';
}

export function canRestoreSourceItem(state: string, permissions: { canArchive: boolean; canTrash: boolean }) {
	return (state === 'archived' && permissions.canArchive) || (state === 'trashed' && permissions.canTrash);
}

export type KeyLifecycleAction = 'archive' | 'trash' | 'restore';

export function keyLifecycleActions(
	state: string,
	permissions: { canArchive: boolean; canTrash: boolean },
): KeyLifecycleAction[] {
	if (!canEditSourceItem(state)) {
		return canRestoreSourceItem(state, permissions) ? ['restore'] : [];
	}

	const actions: KeyLifecycleAction[] = [];

	if (permissions.canArchive) {
		actions.push('archive');
	}

	if (permissions.canTrash) {
		actions.push('trash');
	}

	return actions;
}

export function shouldChangeKeyLifecycle(from: string, to: 'active' | 'archived' | 'trashed') {
	if (from === to) {
		return false;
	}

	if (to === 'active' ? from !== 'archived' && from !== 'trashed' : from !== 'active') {
		throw new Exception(`Cannot change the key from ${from} to ${to}.`, { status: HTTP_CONFLICT });
	}

	return true;
}
