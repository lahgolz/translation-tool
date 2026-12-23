/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

export type { Route, Path } from './schema.d.ts'

const placeholder: any = {}

const routes = {
  'home': {
    methods: ["GET","HEAD"],
    pattern: '/',
    tokens: [[0,"/"]],
    types: placeholder as Registry['home']['types'],
  },
  'session.create': {
    methods: ["GET","HEAD"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['session.create']['types'],
  },
  'session.store': {
    methods: ["POST"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['session.store']['types'],
  },
  'session.destroy': {
    methods: ["POST"],
    pattern: '/logout',
    tokens: [[0,"logout"]],
    types: placeholder as Registry['session.destroy']['types'],
  },
  'password_resets.create': {
    methods: ["GET","HEAD"],
    pattern: '/forgot-password',
    tokens: [[0,"forgot-password"]],
    types: placeholder as Registry['password_resets.create']['types'],
  },
  'password_resets.store': {
    methods: ["POST"],
    pattern: '/forgot-password',
    tokens: [[0,"forgot-password"]],
    types: placeholder as Registry['password_resets.store']['types'],
  },
  'password_resets.edit': {
    methods: ["GET","HEAD"],
    pattern: '/reset-password/:token',
    tokens: [[0,"reset-password"],[1,"token"]],
    types: placeholder as Registry['password_resets.edit']['types'],
  },
  'password_resets.update': {
    methods: ["POST"],
    pattern: '/reset-password',
    tokens: [[0,"reset-password"]],
    types: placeholder as Registry['password_resets.update']['types'],
  },
  'projects.export.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/export',
    tokens: [[0,"projects"],[1,"projectId"],[0,"export"]],
    types: placeholder as Registry['projects.export.create']['types'],
  },
  'projects.export.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/export',
    tokens: [[0,"projects"],[1,"projectId"],[0,"export"]],
    types: placeholder as Registry['projects.export.store']['types'],
  },
  'projects.import.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/import',
    tokens: [[0,"projects"],[1,"projectId"],[0,"import"]],
    types: placeholder as Registry['projects.import.create']['types'],
  },
  'projects.import.preview': {
    methods: ["POST"],
    pattern: '/projects/:projectId/import/preview',
    tokens: [[0,"projects"],[1,"projectId"],[0,"import"],[0,"preview"]],
    types: placeholder as Registry['projects.import.preview']['types'],
  },
  'projects.import.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/import',
    tokens: [[0,"projects"],[1,"projectId"],[0,"import"]],
    types: placeholder as Registry['projects.import.store']['types'],
  },
  'projects.keys.translations.edit': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/keys/:id/translations/:language/edit',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"],[0,"edit"]],
    types: placeholder as Registry['projects.keys.translations.edit']['types'],
  },
  'projects.keys.translations.history': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/keys/:id/translations/:language/history',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"],[0,"history"]],
    types: placeholder as Registry['projects.keys.translations.history']['types'],
  },
  'projects.keys.translations.restore': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/translations/:language/history/:versionId/restore',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"],[0,"history"],[1,"versionId"],[0,"restore"]],
    types: placeholder as Registry['projects.keys.translations.restore']['types'],
  },
  'projects.keys.translations.review': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/translations/:language/review',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"],[0,"review"]],
    types: placeholder as Registry['projects.keys.translations.review']['types'],
  },
  'projects.keys.translations.approve': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/translations/:language/approve',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"],[0,"approve"]],
    types: placeholder as Registry['projects.keys.translations.approve']['types'],
  },
  'projects.keys.translations.requestChanges': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/translations/:language/request-changes',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"],[0,"request-changes"]],
    types: placeholder as Registry['projects.keys.translations.requestChanges']['types'],
  },
  'projects.keys.translations.update': {
    methods: ["PUT"],
    pattern: '/projects/:projectId/keys/:id/translations/:language',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"translations"],[1,"language"]],
    types: placeholder as Registry['projects.keys.translations.update']['types'],
  },
  'projects.keys.discussions.index': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/keys/:id/discussions',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"discussions"]],
    types: placeholder as Registry['projects.keys.discussions.index']['types'],
  },
  'projects.keys.discussions.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/discussions',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"discussions"]],
    types: placeholder as Registry['projects.keys.discussions.store']['types'],
  },
  'projects.keys.discussions.reply': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/discussions/:threadId/replies',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"discussions"],[1,"threadId"],[0,"replies"]],
    types: placeholder as Registry['projects.keys.discussions.reply']['types'],
  },
  'projects.keys.discussions.resolve': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/discussions/:threadId/resolve',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"discussions"],[1,"threadId"],[0,"resolve"]],
    types: placeholder as Registry['projects.keys.discussions.resolve']['types'],
  },
  'projects.keys.discussions.reopen': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/discussions/:threadId/reopen',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"discussions"],[1,"threadId"],[0,"reopen"]],
    types: placeholder as Registry['projects.keys.discussions.reopen']['types'],
  },
  'projects.keys.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/keys/create',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[0,"create"]],
    types: placeholder as Registry['projects.keys.create']['types'],
  },
  'projects.keys.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"]],
    types: placeholder as Registry['projects.keys.store']['types'],
  },
  'projects.keys.edit': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/keys/:id/edit',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"edit"]],
    types: placeholder as Registry['projects.keys.edit']['types'],
  },
  'projects.keys.update': {
    methods: ["PUT"],
    pattern: '/projects/:projectId/keys/:id',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"]],
    types: placeholder as Registry['projects.keys.update']['types'],
  },
  'projects.keys.archive': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/archive',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"archive"]],
    types: placeholder as Registry['projects.keys.archive']['types'],
  },
  'projects.keys.trash': {
    methods: ["DELETE"],
    pattern: '/projects/:projectId/keys/:id',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"]],
    types: placeholder as Registry['projects.keys.trash']['types'],
  },
  'projects.keys.restore': {
    methods: ["POST"],
    pattern: '/projects/:projectId/keys/:id/restore',
    tokens: [[0,"projects"],[1,"projectId"],[0,"keys"],[1,"id"],[0,"restore"]],
    types: placeholder as Registry['projects.keys.restore']['types'],
  },
  'projects.translations.index': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/translations',
    tokens: [[0,"projects"],[1,"projectId"],[0,"translations"]],
    types: placeholder as Registry['projects.translations.index']['types'],
  },
  'admin.roles.create': {
    methods: ["GET","HEAD"],
    pattern: '/admin/roles/create',
    tokens: [[0,"admin"],[0,"roles"],[0,"create"]],
    types: placeholder as Registry['admin.roles.create']['types'],
  },
  'admin.roles.store': {
    methods: ["POST"],
    pattern: '/admin/roles',
    tokens: [[0,"admin"],[0,"roles"]],
    types: placeholder as Registry['admin.roles.store']['types'],
  },
  'admin.roles.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/roles/:slug',
    tokens: [[0,"admin"],[0,"roles"],[1,"slug"]],
    types: placeholder as Registry['admin.roles.destroy']['types'],
  },
  'admin.index': {
    methods: ["GET","HEAD"],
    pattern: '/admin',
    tokens: [[0,"admin"]],
    types: placeholder as Registry['admin.index']['types'],
  },
  'admin.invitations.store': {
    methods: ["POST"],
    pattern: '/admin/invitations',
    tokens: [[0,"admin"],[0,"invitations"]],
    types: placeholder as Registry['admin.invitations.store']['types'],
  },
  'admin.invitations.link': {
    methods: ["GET","HEAD"],
    pattern: '/admin/invitations/:id/link',
    tokens: [[0,"admin"],[0,"invitations"],[1,"id"],[0,"link"]],
    types: placeholder as Registry['admin.invitations.link']['types'],
  },
  'admin.invitations.resend': {
    methods: ["POST"],
    pattern: '/admin/invitations/:id/resend',
    tokens: [[0,"admin"],[0,"invitations"],[1,"id"],[0,"resend"]],
    types: placeholder as Registry['admin.invitations.resend']['types'],
  },
  'admin.invitations.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/invitations/:id',
    tokens: [[0,"admin"],[0,"invitations"],[1,"id"]],
    types: placeholder as Registry['admin.invitations.destroy']['types'],
  },
  'admin.memberships.update': {
    methods: ["PUT"],
    pattern: '/admin/memberships/:id',
    tokens: [[0,"admin"],[0,"memberships"],[1,"id"]],
    types: placeholder as Registry['admin.memberships.update']['types'],
  },
  'admin.memberships.destroy': {
    methods: ["DELETE"],
    pattern: '/admin/memberships/:id',
    tokens: [[0,"admin"],[0,"memberships"],[1,"id"]],
    types: placeholder as Registry['admin.memberships.destroy']['types'],
  },
  'projects.invitations.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/invitations',
    tokens: [[0,"projects"],[1,"projectId"],[0,"invitations"]],
    types: placeholder as Registry['projects.invitations.store']['types'],
  },
  'projects.invitations.link': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/invitations/:id/link',
    tokens: [[0,"projects"],[1,"projectId"],[0,"invitations"],[1,"id"],[0,"link"]],
    types: placeholder as Registry['projects.invitations.link']['types'],
  },
  'projects.invitations.resend': {
    methods: ["POST"],
    pattern: '/projects/:projectId/invitations/:id/resend',
    tokens: [[0,"projects"],[1,"projectId"],[0,"invitations"],[1,"id"],[0,"resend"]],
    types: placeholder as Registry['projects.invitations.resend']['types'],
  },
  'projects.invitations.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:projectId/invitations/:id',
    tokens: [[0,"projects"],[1,"projectId"],[0,"invitations"],[1,"id"]],
    types: placeholder as Registry['projects.invitations.destroy']['types'],
  },
  'projects.memberships.update': {
    methods: ["PUT"],
    pattern: '/projects/:projectId/memberships/:id',
    tokens: [[0,"projects"],[1,"projectId"],[0,"memberships"],[1,"id"]],
    types: placeholder as Registry['projects.memberships.update']['types'],
  },
  'projects.memberships.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:projectId/memberships/:id',
    tokens: [[0,"projects"],[1,"projectId"],[0,"memberships"],[1,"id"]],
    types: placeholder as Registry['projects.memberships.destroy']['types'],
  },
  'invitations.show': {
    methods: ["GET","HEAD"],
    pattern: '/invitations/:token',
    tokens: [[0,"invitations"],[1,"token"]],
    types: placeholder as Registry['invitations.show']['types'],
  },
  'invitations.accept': {
    methods: ["POST"],
    pattern: '/invitations/:token/accept',
    tokens: [[0,"invitations"],[1,"token"],[0,"accept"]],
    types: placeholder as Registry['invitations.accept']['types'],
  },
  'projects.index': {
    methods: ["GET","HEAD"],
    pattern: '/projects',
    tokens: [[0,"projects"]],
    types: placeholder as Registry['projects.index']['types'],
  },
  'projects.store': {
    methods: ["POST"],
    pattern: '/projects',
    tokens: [[0,"projects"]],
    types: placeholder as Registry['projects.store']['types'],
  },
  'projects.create': {
    methods: ["GET","HEAD"],
    pattern: '/projects/create',
    tokens: [[0,"projects"],[0,"create"]],
    types: placeholder as Registry['projects.create']['types'],
  },
  'projects.show': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId',
    tokens: [[0,"projects"],[1,"projectId"]],
    types: placeholder as Registry['projects.show']['types'],
  },
  'projects.update': {
    methods: ["PUT"],
    pattern: '/projects/:projectId',
    tokens: [[0,"projects"],[1,"projectId"]],
    types: placeholder as Registry['projects.update']['types'],
  },
  'projects.settings': {
    methods: ["GET","HEAD"],
    pattern: '/projects/:projectId/settings',
    tokens: [[0,"projects"],[1,"projectId"],[0,"settings"]],
    types: placeholder as Registry['projects.settings']['types'],
  },
  'projects.picture.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/picture',
    tokens: [[0,"projects"],[1,"projectId"],[0,"picture"]],
    types: placeholder as Registry['projects.picture.store']['types'],
  },
  'projects.picture.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:projectId/picture',
    tokens: [[0,"projects"],[1,"projectId"],[0,"picture"]],
    types: placeholder as Registry['projects.picture.destroy']['types'],
  },
  'projects.languages.store': {
    methods: ["POST"],
    pattern: '/projects/:projectId/languages',
    tokens: [[0,"projects"],[1,"projectId"],[0,"languages"]],
    types: placeholder as Registry['projects.languages.store']['types'],
  },
  'projects.languages.destroy': {
    methods: ["DELETE"],
    pattern: '/projects/:projectId/languages/:language',
    tokens: [[0,"projects"],[1,"projectId"],[0,"languages"],[1,"language"]],
    types: placeholder as Registry['projects.languages.destroy']['types'],
  },
  'projects.languages.default': {
    methods: ["PUT"],
    pattern: '/projects/:projectId/languages/:language/default',
    tokens: [[0,"projects"],[1,"projectId"],[0,"languages"],[1,"language"],[0,"default"]],
    types: placeholder as Registry['projects.languages.default']['types'],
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
