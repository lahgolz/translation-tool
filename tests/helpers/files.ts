// A valid, minimal 1x1 transparent PNG. Bodyparser detects file types from the
// magic number for image extensions, so a real PNG is required for the extname
// validation in `vine.file()` to pass.
export const PNG_BUFFER = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=',
	'base64',
);
