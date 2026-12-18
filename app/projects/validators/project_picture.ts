import vine from '@vinejs/vine';

export function projectPictureField() {
	return vine.file({
		size: '2mb',
		extnames: ['jpg', 'jpeg', 'png', 'webp'],
	});
}

export const uploadProjectPictureValidator = vine.create({
	picture: projectPictureField(),
});
