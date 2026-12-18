/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router';

router.where('projectId', { match: /^[1-9]\d{0,9}$/, cast: Number });

router.on('/').redirect('projects.index').as('home');
