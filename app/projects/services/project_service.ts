import type { MultipartFile } from '@adonisjs/core/bodyparser';
import string from '@adonisjs/core/helpers/string';
import logger from '@adonisjs/core/services/logger';
import drive from '@adonisjs/drive/services/main';
import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import Invitation from '#memberships/models/invitation';
import Membership from '#memberships/models/membership';
import Translation from '#source_items/models/translation';

import { lockProject } from '../lib/project_language_scope.ts';
import Project from '../models/project.ts';

const PICTURE_KEY_LENGTH = 24;

type PictureUpload = Pick<MultipartFile, 'extname' | 'moveToDisk'>;
type ProjectInput = { name: string; languages: string[]; defaultLanguage: string; picture?: PictureUpload };

export class ProjectService {
	async createProject(data: ProjectInput) {
		return this.withPicture(data.picture, async (picture) =>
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

			const assignment = await this.assignmentBlocker(project.id, languageCode, transaction);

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

			const assignment = await this.assignmentBlocker(project.id, languageCode, transaction);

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
		return this.withPicture(file, async (picture) => this.changePicture(project.id, picture));
	}

	async removePicture(project: Project) {
		return this.changePicture(project.id, null);
	}

	private async assignmentBlocker(projectId: number, languageCode: string, transaction: TransactionClientContract) {
		const membership = await Membership.query({ client: transaction })
			.where('projectId', projectId)
			.whereHas('languages', (languages) => languages.where('languageCode', languageCode))
			.first();

		if (membership) {
			return 'memberships';
		}

		const invitation = await Invitation.query({ client: transaction })
			.where('projectId', projectId)
			.whereNull('acceptedAt')
			.where('expiresAt', '>=', DateTime.now().toSQL())
			.whereHas('languages', (languages) => languages.where('languageCode', languageCode))
			.first();

		return invitation ? 'invitations' : null;
	}

	private async withPicture<T>(file: PictureUpload | undefined, write: (picture: string | null) => Promise<T>) {
		if (!file) {
			return write(null);
		}

		const key = `projects/${string.generateRandom(PICTURE_KEY_LENGTH)}.${file.extname}`;

		try {
			await file.moveToDisk(key);

			return await write(key);
		} catch (error) {
			await this.cleanPicture(key);

			throw error;
		}
	}

	private async changePicture(projectId: number, picture: string | null) {
		const { project, displaced } = await database.transaction(async (transaction) => {
			const locked = await lockProject(projectId, transaction);
			const previous = locked.picture;
			locked.picture = picture;

			await locked.save();

			return { project: locked, displaced: previous };
		});

		if (displaced) {
			await this.cleanPicture(displaced);
		}

		return project;
	}

	private async cleanPicture(key: string) {
		try {
			const referenced = await Project.query().select('id').where('picture', key).first();

			if (!referenced) {
				await drive.use().delete(key);
			}
		} catch (error) {
			logger.warn({ err: error, key }, 'Could not clean up an unused project picture');
		}
	}
}

export default ProjectService;
