import app from '@adonisjs/core/services/app';
import { BaseSeeder } from '@adonisjs/lucid/seeders';
import database from '@adonisjs/lucid/services/db';

import type { SourceItemLifecycleState, TranslationState } from '#source_items/lib/types';
import { SourceItemService } from '#source_items/services/source_item_service';
import { TranslationService } from '#source_items/services/translation_service';
import env from '#start/env';
import { normalizeAccountEmail } from '#users/lib/account_email';
import User from '#users/models/user';

import Project from '../../models/project.ts';

const LANGUAGES = ['en', 'fr'];

const KEYS: {
	namespace: string;
	keyName: string;
	sourceText: string;
	lifecycleState: SourceItemLifecycleState;
	translation: { text: string; state: Extract<TranslationState, 'translated' | 'reviewed' | 'approved' | 'outdated'> };
	previousSourceText?: string;
}[] = [
	{
		namespace: 'checkout',
		keyName: 'submit_order',
		sourceText: 'Place order',
		lifecycleState: 'active',
		translation: { text: 'Passer la commande', state: 'approved' },
	},
	{
		namespace: 'checkout',
		keyName: 'payment_pending',
		sourceText: 'Waiting for payment',
		lifecycleState: 'active',
		translation: { text: 'En attente du paiement', state: 'translated' },
	},
	{
		namespace: 'account',
		keyName: 'welcome_title',
		sourceText: 'Welcome back',
		lifecycleState: 'active',
		translation: { text: 'Ravi de vous revoir', state: 'reviewed' },
	},
	{
		namespace: 'account',
		keyName: 'legacy_password_hint',
		sourceText: 'Use at least ten characters',
		previousSourceText: 'Use at least eight characters',
		lifecycleState: 'archived',
		translation: { text: 'Utilisez au moins huit caractères', state: 'outdated' },
	},
	{
		namespace: 'notifications',
		keyName: 'old_mobile_message',
		sourceText: 'Update the app to continue',
		lifecycleState: 'trashed',
		translation: { text: 'Mettez à jour l’application pour continuer', state: 'translated' },
	},
];

export default class TestProjectSeeder extends BaseSeeder {
	static readonly environment = ['development'];

	async run() {
		const existingProject = await Project.findBy('name', 'Test');

		if (existingProject) {
			return;
		}

		const admin = await User.findByOrFail('email', normalizeAccountEmail(env.get('DEFAULT_ADMIN_EMAIL')));
		const sourceItems = await app.container.make(SourceItemService);
		const translations = await app.container.make(TranslationService);

		await database.transaction(async (transaction) => {
			const project = await Project.create({ name: 'Test', defaultLanguage: 'en' }, { client: transaction });
			await project.related('languages').createMany(LANGUAGES.map((languageCode) => ({ languageCode })));

			for (const key of KEYS) {
				const sourceItem = await sourceItems.createKey({
					project,
					data: {
						keyName: key.keyName,
						namespace: key.namespace,
						sourceText: key.previousSourceText ?? key.sourceText,
						description: `Test key for ${key.namespace} manual tests`,
					},
					actor: admin,
					client: transaction,
				});

				await translations.update({
					project,
					sourceItem,
					languageCode: 'fr',
					text: key.translation.text,
					actor: admin,
					client: transaction,
				});

				if (key.translation.state !== 'translated') {
					await translations.reviewDecision({
						decision: 'review',
						project,
						sourceItem,
						languageCode: 'fr',
						actor: admin,
						client: transaction,
					});
				}

				if (key.translation.state === 'approved' || key.translation.state === 'outdated') {
					await translations.reviewDecision({
						decision: 'approve',
						project,
						sourceItem,
						languageCode: 'fr',
						actor: admin,
						client: transaction,
					});
				}

				if (key.previousSourceText !== undefined) {
					await sourceItems.updateSourceText({
						project,
						sourceItem,
						newText: key.sourceText,
						actor: admin,
						options: { minorChange: false },
						client: transaction,
					});
				}

				if (key.lifecycleState === 'archived') {
					await sourceItems.archiveKey({
						sourceItem,
						reason: 'Archived test key for manual tests',
						actor: admin,
						client: transaction,
					});
				} else if (key.lifecycleState === 'trashed') {
					await sourceItems.trashKey(sourceItem, admin, transaction);
				}
			}
		});
	}
}
