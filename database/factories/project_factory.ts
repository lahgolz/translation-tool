import factory from '@adonisjs/lucid/factories';

import Project from '#projects/models/project';

export const ProjectFactory = factory
	.define(Project, ({ faker }) => {
		return {
			name: faker.company.name(),
			slug: faker.lorem.slug(),
			defaultLanguage: 'en',
		};
	})
	.build();
