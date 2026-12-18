import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { ValidationError } from '@vinejs/vine';

import Project from '../models/project.ts';
import ProjectLanguage from '../models/project_language.ts';

export class InactiveProjectLanguages extends Error {
	constructor() {
		super('Languages must be active languages of this project');
	}
}

export function assertInitialProjectLanguages(languages: string[], defaultLanguage: string) {
	if (languages.length === 0) {
		throw new ValidationError([{ field: 'languages', message: 'Select at least one language.', rule: 'languages' }]);
	}

	if (new Set(languages).size !== languages.length) {
		throw new ValidationError([
			{
				field: 'languages',
				message: 'Each language can only be selected once.',
				rule: 'languages',
			},
		]);
	}

	if (!languages.includes(defaultLanguage)) {
		throw new ValidationError([
			{ field: 'defaultLanguage', message: 'The selected defaultLanguage is invalid', rule: 'defaultLanguage' },
		]);
	}
}

export async function lockProject(projectId: number, transaction: TransactionClientContract) {
	return Project.query({ client: transaction }).where('id', projectId).forUpdate().firstOrFail();
}

export async function hasActiveLanguages(projectId: number, codes: string[], transaction?: TransactionClientContract) {
	const needed = [...new Set(codes)];
	const active = await ProjectLanguage.query({ client: transaction })
		.select('languageCode')
		.where('projectId', projectId)
		.whereIn('languageCode', needed);

	return active.length === needed.length;
}

export async function lockLanguageScope(
	projectId: number | null,
	codes: string[],
	transaction: TransactionClientContract,
) {
	if (projectId === null) {
		return;
	}

	await lockProject(projectId, transaction);

	if (codes.length > 0 && !(await hasActiveLanguages(projectId, codes, transaction))) {
		throw new InactiveProjectLanguages();
	}
}
