import { Exception } from '@adonisjs/core/exceptions';
import type { HttpContext } from '@adonisjs/core/http';

import type Project from '#projects/models/project';

const HTTP_NOT_FOUND = 404;

type Scope = { kind: 'global' } | { kind: 'project'; project: Project; languages?: Promise<void> };

const resolvedScopes = new WeakMap<HttpContext, Scope>();

function currentProjectScope(context: HttpContext) {
	const scope = resolvedScopes.get(context);

	return scope?.kind === 'project' && scope.project.id === Number(context.params.projectId) ? scope : undefined;
}

export function recognizedProject(context: HttpContext) {
	return currentProjectScope(context)?.project;
}

export function rememberProjectScope(context: HttpContext, project: Project | null) {
	if (project !== recognizedProject(context)) {
		resolvedScopes.set(context, project ? { kind: 'project', project } : { kind: 'global' });
	}
}

function authorizedProject(context: HttpContext) {
	const scope = currentProjectScope(context);

	if (!scope) {
		throw new Exception('Project not found', { status: HTTP_NOT_FOUND });
	}

	return scope;
}

export async function projectForRequest(context: HttpContext, shouldLoadLanguages = true): Promise<Project> {
	const scope = authorizedProject(context);

	if (shouldLoadLanguages) {
		scope.languages ??= scope.project.load('languages');

		await scope.languages;
	}

	return scope.project;
}

export function membershipProject(context: HttpContext) {
	if (context.params.projectId === undefined && resolvedScopes.get(context)?.kind === 'global') {
		return null;
	}

	return authorizedProject(context).project;
}
