import { Exception } from '@adonisjs/core/exceptions';

const HTTP_CONFLICT = 409;

export function canEditSourceItem(state: string) {
	return state === 'active';
}

export function canRestoreSourceItem(state: string, permissions: { canArchive: boolean; canTrash: boolean }) {
	return (state === 'archived' && permissions.canArchive) || (state === 'trashed' && permissions.canTrash);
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
