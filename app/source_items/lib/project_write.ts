import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';

import { lockProject } from '#projects/lib/project_language_scope';
import type Project from '#projects/models/project';

import { assertEditorSource } from './editor_source.ts';

export type ProjectWrite = Readonly<{ project: Project; transaction: TransactionClientContract }>;
export type ProjectWriteClient = ProjectWrite | TransactionClientContract;

export async function withProjectWrite<T>(
	project: Project | number,
	write: (scope: ProjectWrite) => Promise<T>,
	client?: ProjectWriteClient,
): Promise<T> {
	const id = typeof project === 'number' ? project : project.id;
	const expected = typeof project === 'number' ? undefined : project.defaultLanguage;

	const run = async (transaction: TransactionClientContract) => {
		const locked = await lockProject(id, transaction);

		assertEditorSource(locked.defaultLanguage, expected);

		await locked.load('languages');

		return write({ project: locked, transaction });
	};

	if (!client) {
		return database.transaction(run);
	}

	if ('project' in client) {
		if (client.project.id !== id) {
			throw new Error('The write scope belongs to another project.');
		}

		assertEditorSource(client.project.defaultLanguage, expected);

		return write(client);
	}

	return run(client);
}
