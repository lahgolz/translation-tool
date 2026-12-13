import Project from '#projects/models/project';
import { editorSourceVersion, editorValueVersion } from '#source_items/lib/editor_version';
import Translation from '#source_items/models/translation';

export async function editorVersion(projectId: number, itemId: number, language?: string) {
	const { defaultLanguage } = await Project.findOrFail(projectId);
	const code = language ?? defaultLanguage;
	const values = await Translation.query()
		.where('sourceItemId', itemId)
		.whereIn('languageCode', [code, defaultLanguage]);

	return {
		expectedDefaultLanguage: defaultLanguage,
		expectedValue: editorValueVersion(values.find(({ languageCode }) => languageCode === code)),
		expectedSource: await editorSourceVersion(values.find(({ languageCode }) => languageCode === defaultLanguage)),
	};
}
