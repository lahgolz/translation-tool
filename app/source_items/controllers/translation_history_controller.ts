import { inject } from '@adonisjs/core';
import type { HttpContext } from '@adonisjs/core/http';

import { projectForRequest } from '#permissions/middleware/project_scope';

import { editorLocation, editorSaved } from '../lib/editor_location.ts';
import { EditorRejection } from '../lib/editor_rejection.ts';
import { requireEditorVersion } from '../lib/editor_source.ts';
import TranslationVersion from '../models/translation_version.ts';
import { KeyPolicy } from '../policies/key_policy.ts';
import { SourceItemQuery } from '../queries/source_item_query.ts';
import { EditorWrites } from '../services/editor_writes.ts';
import { editorVersionValidator } from '../validators/translations.ts';

const PAGE_SIZE = 20;
const MAX_PAGE = 100_000;

function canRestoreState(
	state: string,
	language: string,
	permissions: Awaited<ReturnType<KeyPolicy['editorPermissions']>>,
) {
	if (state === 'approved') {
		return permissions.approvableLanguageCodes === null || permissions.approvableLanguageCodes.includes(language);
	}

	if (state === 'reviewed') {
		return permissions.reviewableLanguageCodes === null || permissions.reviewableLanguageCodes.includes(language);
	}

	return true;
}

@inject()
export default class TranslationHistoryController {
	constructor(
		private query: SourceItemQuery,
		private writes: EditorWrites,
		private policy: KeyPolicy,
	) {}

	async index(context: HttpContext) {
		const project = await projectForRequest(context);
		const { id, language } = context.params;
		const item = await this.query.findEditorKey({ project, id, languages: [language] });
		const translation = item.translations.find((value) => value.languageCode === language);
		const requestedPage = Number(context.request.input('page', '1'));
		const page = Math.max(1, Math.min(MAX_PAGE, Math.trunc(requestedPage) || 1));

		if (!translation || project.languages.every(({ languageCode }) => languageCode !== language)) {
			return { versions: [], page, hasMore: false };
		}

		const permissions = await this.policy.editorPermissions(context.auth.getUserOrFail(), project);
		const versions = await TranslationVersion.query()
			.where('translationId', translation.id)
			.preload('changedByUser')
			.orderBy('versionNumber', 'desc')
			.offset((page - 1) * PAGE_SIZE)
			.limit(PAGE_SIZE + 1);

		return {
			page,
			hasMore: versions.length > PAGE_SIZE,
			versions: versions.slice(0, PAGE_SIZE).map((version) => ({
				id: version.id,
				versionNumber: version.versionNumber,
				textBefore: version.textBefore,
				textAfter: version.textAfter,
				stateBefore: version.stateBefore,
				stateAfter: version.stateAfter,
				actor: version.changedByUser?.name ?? null,
				changeSource: version.changeSource,
				reason: version.reason,
				importEventId: version.importEventId,
				createdAt: version.createdAt.toISO(),
				canRestoreState: canRestoreState(version.stateAfter, language, permissions),
			})),
		};
	}

	async restore(context: HttpContext) {
		const { params, request, auth, response, session } = context;
		const project = await projectForRequest(context);
		const location = await editorLocation(project, request);

		try {
			const version = requireEditorVersion(
				project.defaultLanguage,
				await request.validateUsing(editorVersionValidator),
			);

			const versionId = Number(params.versionId);

			if (!Number.isSafeInteger(versionId) || versionId < 1) {
				throw new EditorRejection('This version could not be found.');
			}

			const { id } = await this.writes.submit({
				project,
				itemId: params.id,
				language: params.language,
				actor: auth.getUserOrFail(),
				version,
				write: { kind: 'restore', versionId },
			});

			return editorSaved({ response, session, location, id, message: 'Version restored' });
		} catch (error) {
			if (!(error instanceof EditorRejection)) {
				throw error;
			}

			session.flash('error', error.message);

			return response.redirect().back();
		}
	}
}
