import database from '@adonisjs/lucid/services/db';
import { DateTime } from 'luxon';

import { languageAssignmentBlocker } from '#memberships/queries/assignment_query';
import DiscussionThread from '#source_items/models/discussion_thread';
import Translation from '#source_items/models/translation';

import { assertInitialProjectLanguages, lockProject } from '../lib/project_language_scope.ts';
import { changeProjectPicture, type PictureUpload, withProjectPicture } from '../lib/project_picture.ts';
import Project from '../models/project.ts';

type ProjectInput = { name: string; languages: string[]; defaultLanguage: string; picture?: PictureUpload };

export class ProjectService {
	async createProject(data: ProjectInput) {
		assertInitialProjectLanguages(data.languages, data.defaultLanguage);

		return withProjectPicture(data.picture, async (picture) =>
			database.transaction(async (transaction) => {
				const project = await Project.create(
					{ name: data.name, defaultLanguage: data.defaultLanguage, picture },
					{ client: transaction },
				);
				await project.related('languages').createMany(data.languages.map((languageCode) => ({ languageCode })));

				return project;
			}),
		);
	}

	async addLanguage(project: Project, languageCode: string) {
		return database.transaction(async (transaction) => {
			const locked = await lockProject(project.id, transaction);
			const exists = await locked.related('languages').query().where('languageCode', languageCode).first();

			if (exists) {
				return 'duplicate';
			}

			const assignment = await languageAssignmentBlocker(project.id, languageCode, transaction);

			if (assignment) {
				return assignment;
			}

			const inserted = await transaction
				.knexQuery()
				.table('project_languages')
				.insert({ project_id: project.id, language_code: languageCode, created_at: DateTime.now().toSQL() })
				.onConflict(['project_id', 'language_code'])
				.ignore()
				.returning<{ id: number }[]>('id');

			return inserted.length > 0 ? 'added' : 'duplicate';
		});
	}

	async removeLanguage(project: Project, languageCode: string) {
		return database.transaction(async (transaction) => {
			const locked = await lockProject(project.id, transaction);

			if (languageCode === locked.defaultLanguage) {
				return 'default';
			}

			const language = await locked.related('languages').query().where('languageCode', languageCode).first();

			if (!language) {
				return 'missing';
			}

			const inUse = await Translation.query({ client: transaction })
				.select('translations.id')
				.join('source_items', 'source_items.id', 'translations.source_item_id')
				.where('source_items.project_id', project.id)
				.andWhere('translations.language_code', languageCode)
				.first();

			if (inUse) {
				return 'translations';
			}

			const discussion = await DiscussionThread.query({ client: transaction })
				.join('source_items', 'source_items.id', 'discussion_threads.source_item_id')
				.where('source_items.project_id', project.id)
				.where('discussion_threads.language_code', languageCode)
				.first();

			if (discussion) {
				return 'discussions';
			}

			const assignment = await languageAssignmentBlocker(project.id, languageCode, transaction);

			if (assignment) {
				return assignment;
			}

			await language.delete();

			return 'removed';
		});
	}

	async setDefaultLanguage(project: Project, languageCode: string) {
		return database.transaction(async (transaction) => {
			const locked = await lockProject(project.id, transaction);
			const exists = await locked.related('languages').query().where('languageCode', languageCode).first();

			if (!exists) {
				return false;
			}

			locked.defaultLanguage = languageCode;
			await locked.save();

			return true;
		});
	}

	async updateSettings(project: Project, data: { name: string }) {
		project.name = data.name;
		await project.save();

		return project;
	}

	async updatePicture(project: Project, file: PictureUpload) {
		return withProjectPicture(file, async (picture) => changeProjectPicture(project.id, picture));
	}

	async removePicture(project: Project) {
		return changeProjectPicture(project.id, null);
	}
}

export default ProjectService;
