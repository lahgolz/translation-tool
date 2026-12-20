import app from '@adonisjs/core/services/app';
import { test } from '@japa/runner';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import { MembershipService } from '#memberships/services/membership_service';
import { lockProject } from '#projects/lib/project_language_scope';
import Project from '#projects/models/project';
import { ProjectService } from '#projects/services/project_service';
import { compete, competeSettled } from '#test-helpers/concurrency';
import { builtInRole } from '#test-helpers/roles';

const projectService = await app.container.make(ProjectService);

test.group('Concurrent project language changes', () => {
	test('handles two concurrent additions as one added language and one duplicate', async ({ assert }) => {
		const project = await ProjectFactory.create();
		const results = await compete(
			async (transaction) => lockProject(project.id, transaction),
			() => [projectService.addLanguage(project, 'fr'), projectService.addLanguage(project, 'fr')],
		);

		assert.sameMembers(results, ['added', 'duplicate']);

		const matching = await project.related('languages').query().where('languageCode', 'fr');

		assert.lengthOf(matching, 1);
	});

	test('keeps the default language pointed at an existing language under concurrent updates', async ({ assert }) => {
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);
		await compete(
			async (transaction) => lockProject(project.id, transaction),
			() => [projectService.removeLanguage(project, 'fr'), projectService.setDefaultLanguage(project, 'fr')],
		);

		const current = await Project.query().where('id', project.id).preload('languages').firstOrFail();

		assert.include(
			current.languages.map((language) => language.languageCode),
			current.defaultLanguage,
		);
	});

	test('serializes the first language assignment against language removal', async ({ assert }) => {
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const user = await UserFactory.create();
		const membershipService = await app.container.make(MembershipService);
		const role = await builtInRole('translator');
		const [assignment, removal] = await competeSettled(
			async (transaction) => lockProject(project.id, transaction),
			() => [
				membershipService.create({
					user,
					project,
					grant: { roleId: Number(role.id), permissionIds: [], languages: ['fr'] },
				}),
				projectService.removeLanguage(project, 'fr'),
			],
		);
		const language = await project.related('languages').query().where('languageCode', 'fr').first();

		assert.equal(removal.status, 'fulfilled');

		if (assignment.status === 'fulfilled') {
			assert.deepEqual(removal, { status: 'fulfilled', value: 'memberships' });
			assert.isNotNull(language);
		} else {
			assert.match(String(assignment.reason), /active languages/);
			assert.deepEqual(removal, { status: 'fulfilled', value: 'removed' });
			assert.isNull(language);
		}
	});
});
