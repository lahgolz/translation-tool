import { BaseSeeder } from '@adonisjs/lucid/seeders';
import database from '@adonisjs/lucid/services/db';
import { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { DateTime } from 'luxon';

import KeyMetadata from '#source_items/models/key_metadata';
import SourceItem from '#source_items/models/source_item';
import Translation from '#source_items/models/translation';
import type { SourceItemLifecycleState, TranslationState } from '#source_items/types';
import env from '#start/env';
import User from '#users/models/user';

import Project from '../../models/project.ts';
import ProjectLanguage from '../../models/project_language.ts';

const TARGET_LANGUAGES = ['fr'] as const;
type TargetLanguage = (typeof TARGET_LANGUAGES)[number];

const LANGUAGES = ['en', ...TARGET_LANGUAGES];
const VERSIONS: Record<TranslationState, number> = {
	untranslated: 1,
	translated: 1,
	reviewed: 2,
	approved: 3,
	outdated: 2,
};

const KEYS: {
	namespace: string;
	keyName: string;
	sourceText: string;
	lifecycleState: SourceItemLifecycleState;
	translations: Record<TargetLanguage, { text: string; state: TranslationState }>;
}[] = [
	{
		namespace: 'checkout',
		keyName: 'submit_order',
		sourceText: 'Place order',
		lifecycleState: 'active',
		translations: {
			fr: { text: 'Passer la commande', state: 'approved' },
		},
	},
	{
		namespace: 'checkout',
		keyName: 'payment_pending',
		sourceText: 'Waiting for payment',
		lifecycleState: 'active',
		translations: {
			fr: { text: 'En attente du paiement', state: 'translated' },
		},
	},
	{
		namespace: 'account',
		keyName: 'welcome_title',
		sourceText: 'Welcome back',
		lifecycleState: 'active',
		translations: {
			fr: { text: 'Ravi de vous revoir', state: 'approved' },
		},
	},
	{
		namespace: 'account',
		keyName: 'legacy_password_hint',
		sourceText: 'Use at least ten characters',
		lifecycleState: 'archived',
		translations: {
			fr: { text: 'Utilisez au moins huit caractères', state: 'outdated' },
		},
	},
	{
		namespace: 'notifications',
		keyName: 'old_mobile_message',
		sourceText: 'Update the app to continue',
		lifecycleState: 'trashed',
		translations: {
			fr: { text: 'Mettez à jour l’application pour continuer', state: 'translated' },
		},
	},
];

export default class TestProjectSeeder extends BaseSeeder {
	static readonly environment = ['development'];

	async run() {
		const existingProject = await Project.findBy('slug', 'test');

		if (existingProject) {
			return;
		}

		const admin = await User.findByOrFail('email', env.get('DEFAULT_ADMIN_EMAIL'));

		await database.transaction(async (transaction) => {
			const project = await Project.create(
				{
					name: 'Test',
					slug: 'test',
					defaultLanguage: 'en',
				},
				{ client: transaction },
			);

			await ProjectLanguage.createMany(
				LANGUAGES.map((languageCode) => ({ projectId: project.id, languageCode })),
				{ client: transaction },
			);

			for (const key of KEYS) {
				const sourceItem = await SourceItem.create(
					{ projectId: project.id, type: 'key', lifecycleState: key.lifecycleState, createdBy: admin.id },
					{ client: transaction },
				);
				const isArchived = key.lifecycleState === 'archived';

				await KeyMetadata.create(
					{
						sourceItemId: sourceItem.id,
						projectId: project.id,
						keyName: key.keyName,
						namespace: key.namespace,
						description: `Test key for ${key.namespace} manual tests`,
						tags: [],
						archivedAt: isArchived ? DateTime.now().minus({ days: 2 }) : null,
						archivedBy: isArchived ? admin.id : null,
						archiveReason: isArchived ? 'Archived test key for manual tests' : null,
					},
					{ client: transaction },
				);

				await this.createTranslations(sourceItem, key, admin, transaction);
			}
		});
	}

	private async createTranslations(
		sourceItem: SourceItem,
		key: (typeof KEYS)[number],
		admin: User,
		transaction: TransactionClientContract,
	) {
		await Translation.create(
			{
				sourceItemId: sourceItem.id,
				languageCode: 'en',
				text: key.sourceText,
				state: 'translated',
				versionNumber: 1,
				lastSourceVersionSeen: 1,
				updatedBy: admin.id,
			},
			{ client: transaction },
		);

		for (const languageCode of TARGET_LANGUAGES) {
			const translation = key.translations[languageCode];
			const isReviewed = ['reviewed', 'approved', 'outdated'].includes(translation.state);
			const isApproved = ['approved', 'outdated'].includes(translation.state);

			await Translation.create(
				{
					sourceItemId: sourceItem.id,
					languageCode,
					text: translation.text,
					state: translation.state,
					versionNumber: VERSIONS[translation.state],
					lastSourceVersionSeen: 1,
					reviewedBy: isReviewed ? admin.id : null,
					reviewedAt: isReviewed ? DateTime.now().minus({ days: 3 }) : null,
					approvedBy: isApproved ? admin.id : null,
					approvedAt: isApproved ? DateTime.now().minus({ days: 2 }) : null,
					updatedBy: translation.state === 'untranslated' ? null : admin.id,
				},
				{ client: transaction },
			);
		}
	}
}
