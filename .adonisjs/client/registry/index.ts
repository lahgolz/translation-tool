/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

const placeholder: any = {}

const routes = {
  'home': {
    methods: ["GET","HEAD"],
    pattern: '/',
    tokens: [{"old":"/","type":0,"val":"/","end":""}],
    types: placeholder as Registry['home']['types'],
  },
  'session.create': {
    methods: ["GET","HEAD"],
    pattern: '/login',
    tokens: [{"old":"/login","type":0,"val":"login","end":""}],
    types: placeholder as Registry['session.create']['types'],
  },
  'session.store': {
    methods: ["POST"],
    pattern: '/login',
    tokens: [{"old":"/login","type":0,"val":"login","end":""}],
    types: placeholder as Registry['session.store']['types'],
  },
  'session.destroy': {
    methods: ["POST"],
    pattern: '/logout',
    tokens: [{"old":"/logout","type":0,"val":"logout","end":""}],
    types: placeholder as Registry['session.destroy']['types'],
  },
  'password_resets.create': {
    methods: ["GET","HEAD"],
    pattern: '/forgot-password',
    tokens: [{"old":"/forgot-password","type":0,"val":"forgot-password","end":""}],
    types: placeholder as Registry['password_resets.create']['types'],
  },
  'password_resets.store': {
    methods: ["POST"],
    pattern: '/forgot-password',
    tokens: [{"old":"/forgot-password","type":0,"val":"forgot-password","end":""}],
    types: placeholder as Registry['password_resets.store']['types'],
  },
  'password_resets.edit': {
    methods: ["GET","HEAD"],
    pattern: '/reset-password/:token',
    tokens: [{"old":"/reset-password/:token","type":0,"val":"reset-password","end":""},{"old":"/reset-password/:token","type":1,"val":"token","end":""}],
    types: placeholder as Registry['password_resets.edit']['types'],
  },
  'password_resets.update': {
    methods: ["POST"],
    pattern: '/reset-password',
    tokens: [{"old":"/reset-password","type":0,"val":"reset-password","end":""}],
    types: placeholder as Registry['password_resets.update']['types'],
  },
  'projects.index': {
    methods: ["GET","HEAD"],
    pattern: '/projects',
    tokens: [{"old":"/projects","type":0,"val":"projects","end":""}],
    types: placeholder as Registry['projects.index']['types'],
  },
  'projects.store': {
    methods: ["POST"],
    pattern: '/projects',
    tokens: [{"old":"/projects","type":0,"val":"projects","end":""}],
    types: placeholder as Registry['projects.store']['types'],
  },
  'projects.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/create',
    tokens: [{"old":"/projects/create","type":0,"val":"projects","end":""},{"old":"/projects/create","type":0,"val":"create","end":""}],
    types: placeholder as Registry['projects.create']['types'],
  },
  'projects.show': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug',
    tokens: [{"old":"/projects/:slug","type":0,"val":"projects","end":""},{"old":"/projects/:slug","type":1,"val":"slug","end":""}],
    types: placeholder as Registry['projects.show']['types'],
  },
  'projects.update': {
    methods: ["PUT"],
    pattern: '/projects/:slug',
    tokens: [{"old":"/projects/:slug","type":0,"val":"projects","end":""},{"old":"/projects/:slug","type":1,"val":"slug","end":""}],
    types: placeholder as Registry['projects.update']['types'],
  },
  'projects.settings': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/settings',
    tokens: [{"old":"/projects/:slug/settings","type":0,"val":"projects","end":""},{"old":"/projects/:slug/settings","type":1,"val":"slug","end":""},{"old":"/projects/:slug/settings","type":0,"val":"settings","end":""}],
    types: placeholder as Registry['projects.settings']['types'],
  },
  'projects.picture.store': {
    methods: ["POST"],
    pattern: '/projects/:slug/picture',
    tokens: [{"old":"/projects/:slug/picture","type":0,"val":"projects","end":""},{"old":"/projects/:slug/picture","type":1,"val":"slug","end":""},{"old":"/projects/:slug/picture","type":0,"val":"picture","end":""}],
    types: placeholder as Registry['projects.picture.store']['types'],
  },
  'projects.picture.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:slug/picture',
    tokens: [{"old":"/projects/:slug/picture","type":0,"val":"projects","end":""},{"old":"/projects/:slug/picture","type":1,"val":"slug","end":""},{"old":"/projects/:slug/picture","type":0,"val":"picture","end":""}],
    types: placeholder as Registry['projects.picture.destroy']['types'],
  },
  'projects.languages.store': {
    methods: ["POST"],
    pattern: '/projects/:slug/languages',
    tokens: [{"old":"/projects/:slug/languages","type":0,"val":"projects","end":""},{"old":"/projects/:slug/languages","type":1,"val":"slug","end":""},{"old":"/projects/:slug/languages","type":0,"val":"languages","end":""}],
    types: placeholder as Registry['projects.languages.store']['types'],
  },
  'projects.languages.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:slug/languages/:language',
    tokens: [{"old":"/projects/:slug/languages/:language","type":0,"val":"projects","end":""},{"old":"/projects/:slug/languages/:language","type":1,"val":"slug","end":""},{"old":"/projects/:slug/languages/:language","type":0,"val":"languages","end":""},{"old":"/projects/:slug/languages/:language","type":1,"val":"language","end":""}],
    types: placeholder as Registry['projects.languages.destroy']['types'],
  },
  'projects.languages.default': {
    methods: ["PUT"],
    pattern: '/projects/:slug/languages/:language/default',
    tokens: [{"old":"/projects/:slug/languages/:language/default","type":0,"val":"projects","end":""},{"old":"/projects/:slug/languages/:language/default","type":1,"val":"slug","end":""},{"old":"/projects/:slug/languages/:language/default","type":0,"val":"languages","end":""},{"old":"/projects/:slug/languages/:language/default","type":1,"val":"language","end":""},{"old":"/projects/:slug/languages/:language/default","type":0,"val":"default","end":""}],
    types: placeholder as Registry['projects.languages.default']['types'],
  },
  'projects.export.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/export',
    tokens: [{"old":"/projects/:slug/export","type":0,"val":"projects","end":""},{"old":"/projects/:slug/export","type":1,"val":"slug","end":""},{"old":"/projects/:slug/export","type":0,"val":"export","end":""}],
    types: placeholder as Registry['projects.export.create']['types'],
  },
  'projects.export.store': {
    methods: ["POST"],
    pattern: '/projects/:slug/export',
    tokens: [{"old":"/projects/:slug/export","type":0,"val":"projects","end":""},{"old":"/projects/:slug/export","type":1,"val":"slug","end":""},{"old":"/projects/:slug/export","type":0,"val":"export","end":""}],
    types: placeholder as Registry['projects.export.store']['types'],
  },
  'projects.import.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/import',
    tokens: [{"old":"/projects/:slug/import","type":0,"val":"projects","end":""},{"old":"/projects/:slug/import","type":1,"val":"slug","end":""},{"old":"/projects/:slug/import","type":0,"val":"import","end":""}],
    types: placeholder as Registry['projects.import.create']['types'],
  },
  'projects.import.preview': {
    methods: ["POST"],
    pattern: '/projects/:slug/import/preview',
    tokens: [{"old":"/projects/:slug/import/preview","type":0,"val":"projects","end":""},{"old":"/projects/:slug/import/preview","type":1,"val":"slug","end":""},{"old":"/projects/:slug/import/preview","type":0,"val":"import","end":""},{"old":"/projects/:slug/import/preview","type":0,"val":"preview","end":""}],
    types: placeholder as Registry['projects.import.preview']['types'],
  },
  'projects.import.store': {
    methods: ["POST"],
    pattern: '/projects/:slug/import',
    tokens: [{"old":"/projects/:slug/import","type":0,"val":"projects","end":""},{"old":"/projects/:slug/import","type":1,"val":"slug","end":""},{"old":"/projects/:slug/import","type":0,"val":"import","end":""}],
    types: placeholder as Registry['projects.import.store']['types'],
  },
  'projects.keys.translations.edit': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/keys/:id/translations/:language/edit',
    tokens: [{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":0,"val":"translations","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":1,"val":"language","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/edit","type":0,"val":"edit","end":""}],
    types: placeholder as Registry['projects.keys.translations.edit']['types'],
  },
  'projects.keys.translations.review': {
    methods: ["POST"],
    pattern: '/projects/:slug/keys/:id/translations/:language/review',
    tokens: [{"old":"/projects/:slug/keys/:id/translations/:language/review","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/review","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/review","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/review","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/review","type":0,"val":"translations","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/review","type":1,"val":"language","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/review","type":0,"val":"review","end":""}],
    types: placeholder as Registry['projects.keys.translations.review']['types'],
  },
  'projects.keys.translations.approve': {
    methods: ["POST"],
    pattern: '/projects/:slug/keys/:id/translations/:language/approve',
    tokens: [{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":0,"val":"translations","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":1,"val":"language","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/approve","type":0,"val":"approve","end":""}],
    types: placeholder as Registry['projects.keys.translations.approve']['types'],
  },
  'projects.keys.translations.requestChanges': {
    methods: ["POST"],
    pattern: '/projects/:slug/keys/:id/translations/:language/request-changes',
    tokens: [{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":0,"val":"translations","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":1,"val":"language","end":""},{"old":"/projects/:slug/keys/:id/translations/:language/request-changes","type":0,"val":"request-changes","end":""}],
    types: placeholder as Registry['projects.keys.translations.requestChanges']['types'],
  },
  'projects.keys.translations.update': {
    methods: ["PUT"],
    pattern: '/projects/:slug/keys/:id/translations/:language',
    tokens: [{"old":"/projects/:slug/keys/:id/translations/:language","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/translations/:language","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/translations/:language","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/translations/:language","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/translations/:language","type":0,"val":"translations","end":""},{"old":"/projects/:slug/keys/:id/translations/:language","type":1,"val":"language","end":""}],
    types: placeholder as Registry['projects.keys.translations.update']['types'],
  },
  'projects.keys.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/keys/create',
    tokens: [{"old":"/projects/:slug/keys/create","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/create","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/create","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/create","type":0,"val":"create","end":""}],
    types: placeholder as Registry['projects.keys.create']['types'],
  },
  'projects.keys.store': {
    methods: ["POST"],
    pattern: '/projects/:slug/keys',
    tokens: [{"old":"/projects/:slug/keys","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys","type":0,"val":"keys","end":""}],
    types: placeholder as Registry['projects.keys.store']['types'],
  },
  'projects.keys.edit': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/keys/:id/edit',
    tokens: [{"old":"/projects/:slug/keys/:id/edit","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/edit","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/edit","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/edit","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/edit","type":0,"val":"edit","end":""}],
    types: placeholder as Registry['projects.keys.edit']['types'],
  },
  'projects.keys.update': {
    methods: ["PUT"],
    pattern: '/projects/:slug/keys/:id',
    tokens: [{"old":"/projects/:slug/keys/:id","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['projects.keys.update']['types'],
  },
  'projects.keys.archive': {
    methods: ["POST"],
    pattern: '/projects/:slug/keys/:id/archive',
    tokens: [{"old":"/projects/:slug/keys/:id/archive","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/archive","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/archive","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/archive","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/archive","type":0,"val":"archive","end":""}],
    types: placeholder as Registry['projects.keys.archive']['types'],
  },
  'projects.keys.trash': {
    methods: ["DELETE"],
    pattern: '/projects/:slug/keys/:id',
    tokens: [{"old":"/projects/:slug/keys/:id","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['projects.keys.trash']['types'],
  },
  'projects.keys.restore': {
    methods: ["POST"],
    pattern: '/projects/:slug/keys/:id/restore',
    tokens: [{"old":"/projects/:slug/keys/:id/restore","type":0,"val":"projects","end":""},{"old":"/projects/:slug/keys/:id/restore","type":1,"val":"slug","end":""},{"old":"/projects/:slug/keys/:id/restore","type":0,"val":"keys","end":""},{"old":"/projects/:slug/keys/:id/restore","type":1,"val":"id","end":""},{"old":"/projects/:slug/keys/:id/restore","type":0,"val":"restore","end":""}],
    types: placeholder as Registry['projects.keys.restore']['types'],
  },
  'projects.translations.index': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:slug/translations',
    tokens: [{"old":"/projects/:slug/translations","type":0,"val":"projects","end":""},{"old":"/projects/:slug/translations","type":1,"val":"slug","end":""},{"old":"/projects/:slug/translations","type":0,"val":"translations","end":""}],
    types: placeholder as Registry['projects.translations.index']['types'],
  },
  'admin.roles.create': {
    methods: ["GET","HEAD"],
    pattern: '/admin/roles/create',
    tokens: [{"old":"/admin/roles/create","type":0,"val":"admin","end":""},{"old":"/admin/roles/create","type":0,"val":"roles","end":""},{"old":"/admin/roles/create","type":0,"val":"create","end":""}],
    types: placeholder as Registry['admin.roles.create']['types'],
  },
  'admin.roles.store': {
    methods: ["POST"],
    pattern: '/admin/roles',
    tokens: [{"old":"/admin/roles","type":0,"val":"admin","end":""},{"old":"/admin/roles","type":0,"val":"roles","end":""}],
    types: placeholder as Registry['admin.roles.store']['types'],
  },
  'admin.roles.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/roles/:slug',
    tokens: [{"old":"/admin/roles/:slug","type":0,"val":"admin","end":""},{"old":"/admin/roles/:slug","type":0,"val":"roles","end":""},{"old":"/admin/roles/:slug","type":1,"val":"slug","end":""}],
    types: placeholder as Registry['admin.roles.destroy']['types'],
  },
  'admin.index': {
    methods: ["GET","HEAD"],
    pattern: '/admin',
    tokens: [{"old":"/admin","type":0,"val":"admin","end":""}],
    types: placeholder as Registry['admin.index']['types'],
  },
  'admin.invitations.store': {
    methods: ["POST"],
    pattern: '/admin/invitations',
    tokens: [{"old":"/admin/invitations","type":0,"val":"admin","end":""},{"old":"/admin/invitations","type":0,"val":"invitations","end":""}],
    types: placeholder as Registry['admin.invitations.store']['types'],
  },
  'admin.invitations.resend': {
    methods: ["POST"],
    pattern: '/admin/invitations/:id/resend',
    tokens: [{"old":"/admin/invitations/:id/resend","type":0,"val":"admin","end":""},{"old":"/admin/invitations/:id/resend","type":0,"val":"invitations","end":""},{"old":"/admin/invitations/:id/resend","type":1,"val":"id","end":""},{"old":"/admin/invitations/:id/resend","type":0,"val":"resend","end":""}],
    types: placeholder as Registry['admin.invitations.resend']['types'],
  },
  'admin.invitations.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/invitations/:id',
    tokens: [{"old":"/admin/invitations/:id","type":0,"val":"admin","end":""},{"old":"/admin/invitations/:id","type":0,"val":"invitations","end":""},{"old":"/admin/invitations/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['admin.invitations.destroy']['types'],
  },
  'admin.memberships.update': {
    methods: ["PUT"],
    pattern: '/admin/memberships/:id',
    tokens: [{"old":"/admin/memberships/:id","type":0,"val":"admin","end":""},{"old":"/admin/memberships/:id","type":0,"val":"memberships","end":""},{"old":"/admin/memberships/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['admin.memberships.update']['types'],
  },
  'admin.memberships.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/memberships/:id',
    tokens: [{"old":"/admin/memberships/:id","type":0,"val":"admin","end":""},{"old":"/admin/memberships/:id","type":0,"val":"memberships","end":""},{"old":"/admin/memberships/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['admin.memberships.destroy']['types'],
  },
  'projects.invitations.store': {
    methods: ["POST"],
    pattern: '/projects/:slug/invitations',
    tokens: [{"old":"/projects/:slug/invitations","type":0,"val":"projects","end":""},{"old":"/projects/:slug/invitations","type":1,"val":"slug","end":""},{"old":"/projects/:slug/invitations","type":0,"val":"invitations","end":""}],
    types: placeholder as Registry['projects.invitations.store']['types'],
  },
  'projects.invitations.resend': {
    methods: ["POST"],
    pattern: '/projects/:slug/invitations/:id/resend',
    tokens: [{"old":"/projects/:slug/invitations/:id/resend","type":0,"val":"projects","end":""},{"old":"/projects/:slug/invitations/:id/resend","type":1,"val":"slug","end":""},{"old":"/projects/:slug/invitations/:id/resend","type":0,"val":"invitations","end":""},{"old":"/projects/:slug/invitations/:id/resend","type":1,"val":"id","end":""},{"old":"/projects/:slug/invitations/:id/resend","type":0,"val":"resend","end":""}],
    types: placeholder as Registry['projects.invitations.resend']['types'],
  },
  'projects.invitations.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:slug/invitations/:id',
    tokens: [{"old":"/projects/:slug/invitations/:id","type":0,"val":"projects","end":""},{"old":"/projects/:slug/invitations/:id","type":1,"val":"slug","end":""},{"old":"/projects/:slug/invitations/:id","type":0,"val":"invitations","end":""},{"old":"/projects/:slug/invitations/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['projects.invitations.destroy']['types'],
  },
  'projects.memberships.update': {
    methods: ["PUT"],
    pattern: '/projects/:slug/memberships/:id',
    tokens: [{"old":"/projects/:slug/memberships/:id","type":0,"val":"projects","end":""},{"old":"/projects/:slug/memberships/:id","type":1,"val":"slug","end":""},{"old":"/projects/:slug/memberships/:id","type":0,"val":"memberships","end":""},{"old":"/projects/:slug/memberships/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['projects.memberships.update']['types'],
  },
  'projects.memberships.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:slug/memberships/:id',
    tokens: [{"old":"/projects/:slug/memberships/:id","type":0,"val":"projects","end":""},{"old":"/projects/:slug/memberships/:id","type":1,"val":"slug","end":""},{"old":"/projects/:slug/memberships/:id","type":0,"val":"memberships","end":""},{"old":"/projects/:slug/memberships/:id","type":1,"val":"id","end":""}],
    types: placeholder as Registry['projects.memberships.destroy']['types'],
  },
  'invitations.show': {
    methods: ["GET","HEAD"],
    pattern: '/invitations/:token',
    tokens: [{"old":"/invitations/:token","type":0,"val":"invitations","end":""},{"old":"/invitations/:token","type":1,"val":"token","end":""}],
    types: placeholder as Registry['invitations.show']['types'],
  },
  'invitations.accept': {
    methods: ["POST"],
    pattern: '/invitations/:token/accept',
    tokens: [{"old":"/invitations/:token/accept","type":0,"val":"invitations","end":""},{"old":"/invitations/:token/accept","type":1,"val":"token","end":""},{"old":"/invitations/:token/accept","type":0,"val":"accept","end":""}],
    types: placeholder as Registry['invitations.accept']['types'],
  },
} as const satisfies Record<string, AdonisEndpoint>

export { routes }

export const registry = {
  routes,
  $tree: {} as ApiDefinition,
}

declare module '@tuyau/core/types' {
  export interface UserRegistry {
    routes: typeof routes
    $tree: ApiDefinition
  }
}
