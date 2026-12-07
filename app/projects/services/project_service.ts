import type { MultipartFile } from '@adonisjs/core/bodyparser';
import string from '@adonisjs/core/helpers/string';
import drive from '@adonisjs/drive/services/main';
import database from '@adonisjs/lucid/services/db';

import Translation from '#source_items/models/translation';

import Project from '../models/project.ts';

const PICTURE_KEY_LENGTH = 24;

export class ProjectService {
	async createProject(data: { name: string; languages: string[]; defaultLanguage: string; picture?: MultipartFile }) {
		const slug = await this.generateUniqueSlug(data.name);
		const picture = data.picture ? await this.storePicture(data.picture) : null;

		return database.transaction(async (transaction) => {
			const project = await Project.create(
				{
					name: data.name,
					slug: slug,
					defaultLanguage: data.defaultLanguage,
					picture: picture,
				},
				{ client: transaction },
			);

			await project.related('languages').createMany(data.languages.map((languageCode) => ({ languageCode })));

			return project;
		});
	}

	async addLanguage(project: Project, languageCode: string) {
		const exists = await project.related('languages').query().where('languageCode', languageCode).first();

		if (exists) {
			return false;
		}

		await project.related('languages').create({ languageCode });

		return true;
	}

	async removeLanguage(project: Project, languageCode: string) {
		return database.transaction(async (transaction) => {
			const lockedProject = await Project.query({ client: transaction })
				.where('id', project.id)
				.forUpdate()
				.firstOrFail();

			if (languageCode === lockedProject.defaultLanguage) {
				return false;
			}

			const inUse = await Translation.query({ client: transaction })
				.select('translations.*')
				.join('source_items', 'source_items.id', 'translations.source_item_id')
				.where('source_items.project_id', project.id)
				.andWhere('translations.language_code', languageCode)
				.first();

			if (inUse) {
				return false;
			}

			await lockedProject.related('languages').query().where('languageCode', languageCode).delete();

			return true;
		});
	}

	async setDefaultLanguage(project: Project, languageCode: string) {
		return database.transaction(async (transaction) => {
			const lockedProject = await Project.query({ client: transaction })
				.where('id', project.id)
				.forUpdate()
				.firstOrFail();
			const exists = await lockedProject.related('languages').query().where('languageCode', languageCode).first();

			if (!exists) {
				return false;
			}

			lockedProject.defaultLanguage = languageCode;

			await lockedProject.save();

			return true;
		});
	}

	async updateSettings(project: Project, data: { name: string }) {
		if (project.name.toLocaleLowerCase() !== data.name.toLocaleLowerCase()) {
			project.slug = await this.generateUniqueSlug(data.name);
		}

		project.name = data.name;

		await project.save();

		return project;
	}

	async updatePicture(project: Project, file: MultipartFile) {
		if (project.picture) {
			await drive.use().delete(project.picture);
		}

		project.picture = await this.storePicture(file);

		await project.save();

		return project;
	}

	async removePicture(project: Project) {
		if (project.picture) {
			await drive.use().delete(project.picture);

			project.picture = null;

			await project.save();
		}

		return project;
	}

	private async storePicture(file: MultipartFile) {
		const key = `projects/${string.generateRandom(PICTURE_KEY_LENGTH)}.${file.extname}`;

		await file.moveToDisk(key);

		return key;
	}

	private async generateUniqueSlug(name: string) {
		const base = string.slug(name).toLowerCase();
		let slug = base;
		let suffix = 2;

		while (await Project.findBy('slug', slug)) {
			slug = `${base}-${suffix}`;
			suffix += 1;
		}

		return slug;
	}
}

export default ProjectService;
