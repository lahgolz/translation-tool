import factory from '@adonisjs/lucid/factories';

import Translation from '#source_items/models/translation';

export const TranslationFactory = factory
	.define(Translation, ({ faker }) => {
		return {
			languageCode: 'en',
			text: faker.lorem.sentence(),
			state: 'untranslated' as const,
			versionNumber: 1,
			lastSourceVersionSeen: 1,
		};
	})
	.build();
