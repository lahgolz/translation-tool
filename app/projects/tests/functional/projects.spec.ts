import { MultipartFile } from '@adonisjs/core/bodyparser';
import app from '@adonisjs/core/services/app';
import drive from '@adonisjs/drive/services/main';
import database from '@adonisjs/lucid/services/db';
import { Acl } from '@holoyan/adonisjs-permissions';
import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { mock } from 'node:test';

import { ProjectFactory } from '#database/factories/project_factory';
import { UserFactory } from '#database/factories/user_factory';
import Membership from '#memberships/models/membership';
import { InvitationService } from '#memberships/services/invitation_service';
import { MembershipService } from '#memberships/services/membership_service';
import Project from '#projects/models/project';
import { ProjectService } from '#projects/services/project_service';
import { SourceItemService } from '#source_items/services/source_item_service';
import { PNG_BUFFER } from '#test-helpers/files';
import { createUserWithGrants, grantMembership } from '#test-helpers/grants';
import { createRole } from '#test-helpers/roles';

const projectService = await app.container.make(ProjectService);
const sourceItemService = await app.container.make(SourceItemService);

async function createProjectManager() {
	return createUserWithGrants(['project.view', 'project.manage']);
}

async function createProjectViewer() {
	return createUserWithGrants(['project.view']);
}

test.group('Projects', () => {
	test('requires authentication to list projects', async ({ client }) => {
		const response = await client.get('/projects').redirects(0);

		response.assertHeader('location', '/login');
	});

	test('shows an empty landing page to users with no project access', async ({ client }) => {
		const user = await UserFactory.create();

		await Project.create({ name: 'Hidden project', defaultLanguage: 'en' });

		const response = await client.get('/projects').loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaPropsContains({ projects: [], canCreate: false });
	});

	test('lists a Settings-only project without granting overview or creation access', async ({ client }) => {
		const project = await ProjectFactory.create();

		await ProjectFactory.create();

		const user = await createUserWithGrants(['members.manage'], project);

		const list = await client.get('/projects').loginAs(user).withInertia();

		list.assertInertiaPropsContains({
			projects: [{ id: project.id, destination: 'projects.settings', showSettingsAction: false }],
			canCreate: false,
		});

		const overview = await client.get(`/projects/${project.id}`).loginAs(user).redirects(0);

		overview.assertHeader('location', '/projects');

		const settings = await client.get(`/projects/${project.id}/settings`).loginAs(user).withInertia();

		settings.assertInertiaPropsContains({ canManageProject: false, canManageMembers: true });

		const create = await client.get('/projects/create').loginAs(user);

		create.assertStatus(403);
	});

	test('selects one policy destination for each visible project card', async ({ client, assert }) => {
		const user = await UserFactory.create();
		const [view, settings, both, hidden] = await ProjectFactory.createMany(4);

		await grantMembership(user, ['project.view'], view);
		await grantMembership(user, ['members.manage'], settings);
		await grantMembership(user, ['project.view', 'project.manage'], both);

		const page = await client.get('/projects').loginAs(user).withInertia();
		const cards = page.inertiaProps.projects as { id: number; destination: string; showSettingsAction: boolean }[];

		assert.lengthOf(cards, 3);
		assert.isFalse(cards.some((card) => card.id === hidden.id));
		assert.deepInclude(
			cards.find((card) => card.id === view.id),
			{ destination: 'projects.show', showSettingsAction: false },
		);
		assert.deepInclude(
			cards.find((card) => card.id === settings.id),
			{ destination: 'projects.settings', showSettingsAction: false },
		);
		assert.deepInclude(
			cards.find((card) => card.id === both.id),
			{ destination: 'projects.show', showSettingsAction: true },
		);
	});

	test('shares grant reads across project cards and reuses the project resolved by ACL', async ({
		client,
		assert,
		cleanup,
	}) => {
		const actor = await createUserWithGrants(['project.manage']);
		const projects = await ProjectFactory.createMany(12);

		for (const { id } of projects) {
			const role = await createRole(`editor-${id}`, `Editor ${id}`);

			await Acl.role(role).sync(['project.view', 'translation.import']);
			await Membership.create({ userId: actor.id, projectId: id, roleId: Number(role.id) });
		}

		const connection = database.connection().getWriteClient();
		const statements: { sql: string; bindings: unknown[] }[] = [];
		const onQuery = (statement: (typeof statements)[number]) => {
			statements.push(statement);
		};
		const roleQueries = () => statements.filter(({ sql }) => /join ["`]model_permissions["`]/i.test(sql));

		connection.on('query', onQuery);
		cleanup(() => {
			connection.removeListener('query', onQuery);
		});

		const list = await client.get('/projects').loginAs(actor).withInertia();

		list.assertStatus(200);
		assert.lengthOf(list.inertiaProps.projects, projects.length);
		assert.lengthOf(
			statements.filter(({ sql }) => /from ["`]memberships["`]/i.test(sql)),
			1,
		);
		assert.lengthOf(roleQueries(), 1);

		statements.length = 0;

		const editor = await client.get(`/projects/${projects[0].id}/import`).loginAs(actor).withInertia();

		editor.assertStatus(200);
		assert.lengthOf(
			statements.filter(({ sql }) => /from ["`]projects["`]/i.test(sql)),
			1,
		);
		assert.lengthOf(
			statements.filter(({ sql }) => /from ["`]memberships["`]/i.test(sql)),
			1,
		);

		const localRole = await Membership.findByOrFail('projectId', projects[0].id);

		assert.deepEqual(
			roleQueries().map(({ bindings }) => bindings.filter((value) => typeof value === 'number')),
			[[Number(localRole.roleId)]],
		);
	});

	test('lists projects for an authorized user', async ({ client }) => {
		const user = await createProjectManager();

		await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client.get('/projects').loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('projects/index');
		response.assertInertiaPropsContains({
			projects: [{ name: 'Marketing site', defaultLanguage: 'en' }],
		});
	});

	test('creates a project', async ({ client, assert }) => {
		const user = await createProjectManager();

		const response = await client
			.post('/projects')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Marketing site', 'languages[]': ['en'], defaultLanguage: 'en' });

		const project = await Project.findByOrFail('name', 'Marketing site');

		response.assertHeader('location', `/projects/${project.id}`);
		assert.equal(project.name, 'Marketing site');
		assert.equal(project.defaultLanguage, 'en');
	});

	test('creates a project with multiple languages', async ({ client, assert }) => {
		const user = await createProjectManager();

		await client
			.post('/projects')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Marketing site', 'languages[]': ['en', 'fr', 'de'], defaultLanguage: 'fr' });

		const project = await Project.findByOrFail('name', 'Marketing site');

		await project.load('languages');

		assert.equal(project.defaultLanguage, 'fr');
		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en', 'fr', 'de'],
		);

		const response = await client.get('/projects').loginAs(user).withInertia();

		response.assertInertiaPropsContains({
			projects: [{ id: project.id, languages: ['en', 'fr', 'de'] }],
		});
	});

	test('creates a project with a picture', async ({ client, assert }) => {
		using fakeDisk = drive.fake('s3');
		const user = await createProjectManager();

		const response = await client
			.post('/projects')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.field('name', 'Marketing site')
			.field('languages[]', 'en')
			.field('defaultLanguage', 'en')
			.file('picture', PNG_BUFFER, { filename: 'picture.png', contentType: 'image/png' });

		const project = await Project.findByOrFail('name', 'Marketing site');

		response.assertHeader('location', `/projects/${project.id}`);
		assert.isNotNull(project.picture);
		fakeDisk.assertExists(project.picture ?? '');
	});

	test('redirects duplicate project names to distinct ID-based URLs', async ({ client, assert }) => {
		const user = await createProjectManager();

		const first = await client
			.post('/projects')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Marketing site', 'languages[]': ['en'], defaultLanguage: 'en' });
		const second = await client
			.post('/projects')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Marketing site', 'languages[]': ['fr'], defaultLanguage: 'fr' });

		const projects = await Project.query().where('name', 'Marketing site').orderBy('id', 'asc');

		assert.lengthOf(projects, 2);
		first.assertHeader('location', `/projects/${projects[0].id}`);
		second.assertHeader('location', `/projects/${projects[1].id}`);
	});

	test('rejects project creation for a user without the project.manage permission', async ({ client }) => {
		const user = await createProjectViewer();

		const response = await client
			.post('/projects')
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Marketing site', 'languages[]': ['en'], defaultLanguage: 'en' });

		response.assertStatus(403);
	});

	test('validates project creation input', async ({ client }) => {
		const user = await createProjectManager();

		const response = await client
			.post('/projects')
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/projects/create')
			.form({ name: '', defaultLanguage: '' });

		response.assertInertiaPropsContains({
			errors: {
				name: 'The name field must be defined',
				languages: 'The languages field must be defined',
				defaultLanguage: 'The defaultLanguage field must be defined',
			},
		});
	});

	test('requires at least one language', async ({ client }) => {
		const user = await createProjectManager();

		const response = await client
			.post('/projects')
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/projects/create')
			.json({ name: 'Marketing site', languages: [], defaultLanguage: 'en' });

		response.assertInertiaPropsContains({
			errors: { languages: 'The languages field must have at least 1 items' },
		});
	});

	test('preserves project names and assigns distinct IDs to concurrent creations', async ({ assert }) => {
		const data = { languages: ['en'], defaultLanguage: 'en' };
		const namedCreate = await projectService.createProject({ ...data, name: 'Create' });
		const unicode = await projectService.createProject({ ...data, name: '日本語' });
		const [first, second] = await Promise.all([
			projectService.createProject({ ...data, name: 'Concurrent project' }),
			projectService.createProject({ ...data, name: 'Concurrent project' }),
		]);

		assert.equal(namedCreate.name, 'Create');
		assert.equal(unicode.name, '日本語');
		assert.notEqual(first.id, second.id);
	});

	test('rejects a default language that is not among the selected languages', async ({ client }) => {
		const user = await createProjectManager();

		const response = await client
			.post('/projects')
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/projects/create')
			.form({ name: 'Marketing site', 'languages[]': ['en', 'fr'], defaultLanguage: 'de' });

		response.assertInertiaPropsContains({
			errors: { defaultLanguage: 'The selected defaultLanguage is invalid' },
		});
	});

	test('rejects duplicate initial language codes before picture staging', async ({ client, assert }) => {
		using disk = drive.fake('s3');
		const user = await createProjectManager();
		const response = await client
			.post('/projects')
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/projects/create')
			.json({ name: 'Duplicate languages', languages: ['en', 'en'], defaultLanguage: 'en' });

		response.assertInertiaPropsContains({ errors: { languages: 'Each language can only be selected once.' } });

		let wasUploaded = false;

		await assert.rejects(async () =>
			projectService.createProject({
				name: 'Duplicate languages',
				languages: ['en', 'en'],
				defaultLanguage: 'en',
				picture: {
					extname: 'png',
					async moveToDisk(key: string) {
						wasUploaded = true;
						await disk.put(key, 'picture');
					},
				},
			}),
		);
		assert.isFalse(wasUploaded);
		assert.isNull(await Project.findBy('name', 'Duplicate languages'));
	});

	test('shows a project by ID', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client.get(`/projects/${project.id}`).loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('projects/show');
		response.assertInertiaPropsContains({
			project: { id: project.id, name: 'Marketing site' },
			breadcrumbs: [
				{ title: 'Projects', url: '/projects' },
				{ title: 'Marketing site', url: `/projects/${project.id}` },
			],
		});
		assert.notProperty(response.body().props.project, 'slug');

		const legacyUrl = await client.get('/projects/marketing-site').loginAs(user);

		legacyUrl.assertStatus(404);
	});

	test('redirects the home page to the projects list', async ({ client }) => {
		const user = await createProjectManager();

		const response = await client.get('/').loginAs(user).redirects(0);

		response.assertHeader('location', '/projects');
	});

	test('opens the create project modal for an authorized user', async ({ client }) => {
		const user = await createProjectManager();

		const response = await client.get('/projects/create').loginAs(user);

		response.assertStatus(200);
	});

	test('rejects the create project modal for a user without the project.manage permission', async ({ client }) => {
		const user = await createProjectViewer();

		const response = await client.get('/projects/create').loginAs(user);

		response.assertStatus(403);
	});

	test('shows the settings page for an authorized user', async ({ client }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client.get(`/projects/${project.id}/settings`).loginAs(user).withInertia();

		response.assertStatus(200);
		response.assertInertiaComponent('projects/settings');
		response.assertInertiaPropsContains({
			project: { name: 'Marketing site' },
			breadcrumbs: [
				{ title: 'Projects', url: '/projects' },
				{ title: 'Marketing site', url: `/projects/${project.id}` },
				{ title: 'Settings', url: `/projects/${project.id}/settings` },
			],
		});
	});

	test('rejects the settings page for a user without the project.manage permission', async ({ client }) => {
		const user = await createProjectViewer();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client.get(`/projects/${project.id}/settings`).loginAs(user).redirects(0);

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('gives a nonexistent ID the same response as an inaccessible one', async ({ client, assert }) => {
		const user = await createProjectViewer();
		const project = await Project.create({ name: 'Marketing site', defaultLanguage: 'en' });

		const inaccessible = await client.get(`/projects/${project.id}/settings`).loginAs(user).redirects(0);
		const nonexistent = await client
			.get(`/projects/${project.id + 1}/settings`)
			.loginAs(user)
			.redirects(0);
		const oversized = await client.get('/projects/2147483648/settings').loginAs(user).redirects(0);

		assert.equal(inaccessible.status(), nonexistent.status());
		oversized.assertStatus(inaccessible.status());
		inaccessible.assertFlashMessage('error', "You don't have permission to do that.");
		nonexistent.assertFlashMessage('error', "You don't have permission to do that.");
	});

	test('updates project settings', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client
			.put(`/projects/${project.id}`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Marketing Site' });

		response.assertHeader('location', `/projects/${project.id}`);

		await project.refresh();

		assert.equal(project.name, 'Marketing Site');
	});

	test('uploads a project picture via the dedicated endpoint', async ({ client, assert }) => {
		using fakeDisk = drive.fake('s3');
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client
			.post(`/projects/${project.id}/picture`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.file('picture', PNG_BUFFER, { filename: 'picture.png', contentType: 'image/png' });

		response.assertStatus(302);

		await project.refresh();

		assert.isNotNull(project.picture);
		fakeDisk.assertExists(project.picture ?? '');
	});

	test('replaces the existing project picture and removes the old file', async ({ client, assert }) => {
		using fakeDisk = drive.fake('s3');
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
			picture: 'projects/old.png',
		});

		await fakeDisk.put('projects/old.png', 'old-image');

		const response = await client
			.post(`/projects/${project.id}/picture`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.file('picture', PNG_BUFFER, { filename: 'new.png', contentType: 'image/png' });

		response.assertStatus(302);

		await project.refresh();

		assert.isNotNull(project.picture);
		assert.notEqual(project.picture, 'projects/old.png');
		fakeDisk.assertExists(project.picture ?? '');
		fakeDisk.assertMissing('projects/old.png');
	});

	test('deletes the project picture via the dedicated endpoint', async ({ client, assert }) => {
		using fakeDisk = drive.fake('s3');
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
			picture: 'projects/old.png',
		});

		await fakeDisk.put('projects/old.png', 'old-image');

		const response = await client.delete(`/projects/${project.id}/picture`).loginAs(user).redirects(0).withCsrfToken();

		response.assertStatus(302);

		await project.refresh();

		assert.isNull(project.picture);
		fakeDisk.assertMissing('projects/old.png');
	});

	test('keeps the existing image when storage fails during replacement', async ({ assert }) => {
		using disk = drive.fake('s3');
		const project = await ProjectFactory.merge({ picture: 'projects/current.png' }).create();

		await disk.put('projects/current.png', 'current-image');

		let staged = '';
		const picture = {
			extname: 'png',
			async moveToDisk(key: string) {
				staged = key;

				await disk.put(key, 'replacement');

				throw new Error('Storage interrupted');
			},
		};

		await assert.rejects(async () => projectService.updatePicture(project, picture), /Validation failure/);

		await project.refresh();

		assert.equal(project.picture, 'projects/current.png');
		disk.assertExists('projects/current.png');
		assert.isNotEmpty(staged);
		disk.assertMissing(staged);
	});

	test('returns the same picture validation error for creation and replacement storage failures', async ({
		client,
		assert,
		cleanup,
	}) => {
		using disk = drive.fake('s3');
		const user = await createProjectManager();
		const project = await ProjectFactory.merge({ picture: 'projects/current.png' }).create();

		await disk.put('projects/current.png', 'current-image');

		const staged: string[] = [];
		const failure = mock.method(MultipartFile.prototype, 'moveToDisk', async (key: string) => {
			staged.push(key);

			await disk.put(key, 'partial-image');

			throw new Error('Storage interrupted');
		});

		cleanup(() => failure.mock.restore());

		const errors = { picture: 'Could not upload the picture. Please try again.' };
		const create = await client
			.post('/projects')
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', '/projects/create')
			.field('name', 'Failed project picture')
			.field('languages[]', 'en')
			.field('defaultLanguage', 'en')
			.file('picture', PNG_BUFFER, { filename: 'picture.png', contentType: 'image/png' });

		create.assertInertiaPropsContains({ errors });

		const replace = await client
			.post(`/projects/${project.id}/picture`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/settings`)
			.file('picture', PNG_BUFFER, { filename: 'picture.png', contentType: 'image/png' });

		replace.assertInertiaPropsContains({ errors });

		await project.refresh();

		assert.equal(project.picture, 'projects/current.png');
		assert.isNull(await Project.findBy('name', 'Failed project picture'));
		assert.lengthOf(staged, 2);
		disk.assertExists('projects/current.png');

		for (const key of staged) {
			disk.assertMissing(key);
		}
	});

	test('cleans up an uploaded image when project creation rolls back', async ({ assert, cleanup }) => {
		using disk = drive.fake('s3');
		let staged = '';
		const picture = {
			extname: 'png',
			async moveToDisk(key: string) {
				staged = key;

				await disk.put(key, 'new-picture');
			},
		};

		const failure = mock.method(Project, 'create', async () => {
			throw new Error('Persistence interrupted');
		});

		cleanup(() => failure.mock.restore());

		await assert.rejects(
			async () =>
				projectService.createProject({
					name: 'Rollback project',
					languages: ['en'],
					defaultLanguage: 'en',
					picture,
				}),
			/Persistence interrupted/,
		);

		assert.isNull(await Project.findBy('name', 'Rollback project'));
		assert.isNotEmpty(staged);
		disk.assertMissing(staged);
	});

	test('keeps the existing image and releases the staged file on a persistence failure', async ({
		assert,
		cleanup,
	}) => {
		using disk = drive.fake('s3');
		const project = await ProjectFactory.merge({ picture: 'projects/current.png' }).create();

		await disk.put('projects/current.png', 'current-image');

		let staged = '';
		const picture = {
			extname: 'png',
			async moveToDisk(key: string) {
				staged = key;

				await disk.put(key, 'replacement');
			},
		};
		const failure = mock.method(Project.prototype, 'save', async () => {
			throw new Error('Persistence interrupted');
		});

		cleanup(() => failure.mock.restore());

		await assert.rejects(async () => projectService.updatePicture(project, picture), /Persistence interrupted/);
		await project.refresh();

		assert.equal(project.picture, 'projects/current.png');
		disk.assertExists('projects/current.png');
		assert.isNotEmpty(staged);
		disk.assertMissing(staged);
	});

	test('rejects project picture uploads for a user without the project.manage permission', async ({
		client,
		assert,
	}) => {
		const viewer = await createProjectViewer();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client
			.post(`/projects/${project.id}/picture`)
			.loginAs(viewer)
			.redirects(0)
			.withCsrfToken()
			.file('picture', PNG_BUFFER, { filename: 'picture.png', contentType: 'image/png' });

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertFlashMessage('error', "You don't have permission to do that.");

		await project.refresh();

		assert.isNull(project.picture);
	});

	test('rejects project settings updates for a user without the project.manage permission', async ({
		client,
		assert,
	}) => {
		await createProjectManager();

		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const viewer = await createProjectViewer();

		const response = await client
			.put(`/projects/${project.id}`)
			.loginAs(viewer)
			.redirects(0)
			.withCsrfToken()
			.form({ name: 'Renamed' });

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertFlashMessage('error', "You don't have permission to do that.");

		await project.refresh();

		assert.equal(project.name, 'Marketing site');
	});

	test('adds a language to an existing project', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.id}/languages`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ language: 'fr' });

		response.assertStatus(302);

		await project.load('languages');

		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en', 'fr'],
		);
	});

	test('does not duplicate a language that has already been added', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.id}/languages`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken()
			.form({ language: 'en' });

		response.assertStatus(302);

		await project.load('languages');

		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en'],
		);
	});

	test('validates the language code format when adding a language', async ({ client }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		const response = await client
			.post(`/projects/${project.id}/languages`)
			.loginAs(user)
			.withInertia()
			.withCsrfToken()
			.header('referer', `/projects/${project.id}/settings`)
			.form({ language: 'not a code' });

		response.assertInertiaPropsContains({
			errors: { language: 'The language field format is invalid' },
		});
	});

	test('rejects adding a language for a user without the project.manage permission', async ({ client, assert }) => {
		const viewer = await createProjectViewer();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.post(`/projects/${project.id}/languages`)
			.loginAs(viewer)
			.redirects(0)
			.withCsrfToken()
			.form({ language: 'fr' });

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertFlashMessage('error', "You don't have permission to do that.");

		await project.load('languages');

		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en'],
		);
	});

	test('removes a language from an existing project', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client
			.delete(`/projects/${project.id}/languages/fr`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		response.assertStatus(302);

		await project.load('languages');

		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en'],
		);
	});

	test('explains membership, pending invitation, and missing language removal outcomes', async ({ client, assert }) => {
		const invitationService = await app.container.make(InvitationService);
		const project = await ProjectFactory.merge({ defaultLanguage: 'en' }).create();

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const manager = await createProjectManager();
		const member = await UserFactory.create();
		const membership = await grantMembership(member, ['project.view'], project);

		await membership.related('languages').create({ languageCode: 'fr' });

		const invitation = await invitationService.create({
			email: 'pending@example.test',
			project,
			grant: { roleId: null, permissionIds: [], languages: ['fr'] },
			invitedBy: manager,
		});
		const remove = async () =>
			client.delete(`/projects/${project.id}/languages/fr`).loginAs(manager).withCsrfToken().redirects(0);

		const assigned = await remove();

		assigned.assertFlashMessage('error', 'Remove membership assignments for this language before removing it');

		await membership.delete();

		const pending = await remove();

		pending.assertFlashMessage('error', 'Revoke pending invitations for this language before removing it');

		invitation.expiresAt = DateTime.now().minus({ days: 1 });

		await invitation.save();

		const accepted = await invitationService.create({
			email: 'accepted@example.test',
			project,
			grant: { roleId: null, permissionIds: [], languages: ['fr'] },
			invitedBy: manager,
		});
		accepted.acceptedAt = DateTime.now();

		await accepted.save();

		const revoked = await invitationService.create({
			email: 'revoked@example.test',
			project,
			grant: { roleId: null, permissionIds: [], languages: ['fr'] },
			invitedBy: manager,
		});
		const pendingAgain = await remove();

		pendingAgain.assertFlashMessage('error', 'Revoke pending invitations for this language before removing it');

		await revoked.delete();

		const removed = await remove();

		removed.assertFlashMessage('success', 'Language removed');

		const missing = await remove();

		missing.assertFlashMessage('error', 'That language is not part of this project');

		assert.isNull(await project.related('languages').query().where('languageCode', 'fr').first());
		assert.isNotNull(await invitation.related('languages').query().where('languageCode', 'fr').first());
		assert.isNotNull(await accepted.related('languages').query().where('languageCode', 'fr').first());
	});

	test('rejects assignments and legacy invitation acceptance for removed languages', async ({ assert }) => {
		const membershipService = await app.container.make(MembershipService);
		const invitationService = await app.container.make(InvitationService);
		const project = await ProjectFactory.create();

		await project.related('languages').create({ languageCode: 'fr' });

		const author = await UserFactory.create();
		const user = await UserFactory.create();
		const grant = { roleId: null, permissionIds: [], languages: ['fr'] };
		const invitation = await invitationService.create({ email: user.email, project, grant, invitedBy: author });

		await project.related('languages').query().where('languageCode', 'fr').delete();

		await assert.rejects(async () => membershipService.create({ user, project, grant }), /active languages/);
		assert.deepEqual(await invitationService.accept(invitation.token, user), {
			success: false,
			failure: 'languages_unavailable',
		});
		assert.equal(await projectService.addLanguage(project, 'fr'), 'invitations');
		assert.isNull(await membershipService.findFor(user, project));
	});

	test('refuses to remove the default language', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client
			.delete(`/projects/${project.id}/languages/en`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		response.assertStatus(302);

		await project.load('languages');

		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en', 'fr'],
		);
	});

	test('rejects removing a language for a user without the project.manage permission', async ({ client, assert }) => {
		const viewer = await createProjectViewer();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client
			.delete(`/projects/${project.id}/languages/fr`)
			.loginAs(viewer)
			.redirects(0)
			.withCsrfToken();

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertFlashMessage('error', "You don't have permission to do that.");

		await project.load('languages');

		assert.sameMembers(
			project.languages.map((language) => language.languageCode),
			['en', 'fr'],
		);
	});

	test('changes the default language of a project', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client
			.put(`/projects/${project.id}/languages/fr/default`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		response.assertStatus(302);

		await project.refresh();

		assert.equal(project.defaultLanguage, 'fr');
	});

	test('refuses to set a default language that is not part of the project', async ({ client, assert }) => {
		const user = await createProjectManager();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').create({ languageCode: 'en' });

		const response = await client
			.put(`/projects/${project.id}/languages/de/default`)
			.loginAs(user)
			.redirects(0)
			.withCsrfToken();

		response.assertStatus(302);

		await project.refresh();

		assert.equal(project.defaultLanguage, 'en');
	});

	test('rejects changing the default language for a user without the project.manage permission', async ({
		client,
		assert,
	}) => {
		const viewer = await createProjectViewer();
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const response = await client
			.put(`/projects/${project.id}/languages/fr/default`)
			.loginAs(viewer)
			.redirects(0)
			.withCsrfToken();

		response.assertHeader('location', `/projects/${project.id}`);
		response.assertFlashMessage('error', "You don't have permission to do that.");

		await project.refresh();

		assert.equal(project.defaultLanguage, 'en');
	});

	test('keeps a language that is still used by a source item, even after the default language moves on', async ({
		assert,
	}) => {
		const project = await Project.create({
			name: 'Marketing site',
			defaultLanguage: 'en',
		});

		await project.related('languages').createMany([{ languageCode: 'en' }, { languageCode: 'fr' }]);

		const actor = await UserFactory.create();

		await sourceItemService.createKey({ project, data: { keyName: 'auth.title', sourceText: 'Sign in' }, actor });

		await projectService.setDefaultLanguage(project, 'fr');

		const removed = await projectService.removeLanguage(project, 'en');

		assert.equal(removed, 'translations');

		const current = await Project.query().where('id', project.id).preload('languages').firstOrFail();

		assert.include(
			current.languages.map((language) => language.languageCode),
			'en',
		);
	});
});
