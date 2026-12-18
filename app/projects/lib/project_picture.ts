import type { MultipartFile } from '@adonisjs/core/bodyparser';
import string from '@adonisjs/core/helpers/string';
import logger from '@adonisjs/core/services/logger';
import drive from '@adonisjs/drive/services/main';
import database from '@adonisjs/lucid/services/db';
import { ValidationError } from '@vinejs/vine';

import Project from '../models/project.ts';
import { lockProject } from './project_language_scope.ts';

const PICTURE_KEY_LENGTH = 24;
export type PictureUpload = Pick<MultipartFile, 'extname' | 'moveToDisk'>;

async function cleanPicture(key: string) {
	try {
		const referenced = await Project.query().select('id').where('picture', key).first();

		if (!referenced) {
			await drive.use().delete(key);
		}
	} catch (error) {
		logger.warn({ err: error, key }, 'Could not clean up an unused project picture');
	}
}

async function stagePicture(file: PictureUpload, key: string) {
	try {
		await file.moveToDisk(key);
	} catch (error) {
		logger.error({ err: error, key }, 'Could not upload project picture');

		throw new ValidationError([
			{ field: 'picture', message: 'Could not upload the picture. Please try again.', rule: 'upload' },
		]);
	}
}

export async function withProjectPicture<T>(
	file: PictureUpload | undefined,
	write: (picture: string | null) => Promise<T>,
) {
	if (!file) {
		return write(null);
	}

	const key = `projects/${string.generateRandom(PICTURE_KEY_LENGTH)}.${file.extname}`;

	try {
		await stagePicture(file, key);

		return await write(key);
	} catch (error) {
		await cleanPicture(key);

		throw error;
	}
}

export async function changeProjectPicture(projectId: number, picture: string | null) {
	const { project, displaced } = await database.transaction(async (transaction) => {
		const locked = await lockProject(projectId, transaction);
		const previous = locked.picture;

		locked.picture = picture;

		await locked.save();

		return { project: locked, displaced: previous };
	});

	if (displaced) {
		await cleanPicture(displaced);
	}

	return project;
}
