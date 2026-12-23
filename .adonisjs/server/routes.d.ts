import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'home': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'password_resets.create': { paramsTuple?: []; params?: {} }
    'password_resets.store': { paramsTuple?: []; params?: {} }
    'password_resets.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'password_resets.update': { paramsTuple?: []; params?: {} }
    'projects.export.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.export.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.preview': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.translations.edit': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.history': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.restore': { paramsTuple: [ParamValue,ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue,'versionId': ParamValue} }
    'projects.keys.translations.review': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.approve': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.requestChanges': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.update': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.discussions.index': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.discussions.store': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.discussions.reply': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'threadId': ParamValue} }
    'projects.keys.discussions.resolve': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'threadId': ParamValue} }
    'projects.keys.discussions.reopen': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'threadId': ParamValue} }
    'projects.keys.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.edit': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.update': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.archive': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.trash': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.restore': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.translations.index': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'admin.roles.create': { paramsTuple?: []; params?: {} }
    'admin.roles.store': { paramsTuple?: []; params?: {} }
    'admin.roles.destroy': { paramsTuple: [ParamValue]; params: {'slug': ParamValue} }
    'admin.index': { paramsTuple?: []; params?: {} }
    'admin.invitations.store': { paramsTuple?: []; params?: {} }
    'admin.invitations.link': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.invitations.resend': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.invitations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.memberships.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.memberships.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'projects.invitations.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.invitations.link': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.invitations.resend': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.invitations.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.memberships.update': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.memberships.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'invitations.accept': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'projects.index': { paramsTuple?: []; params?: {} }
    'projects.store': { paramsTuple?: []; params?: {} }
    'projects.create': { paramsTuple?: []; params?: {} }
    'projects.show': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.update': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.settings': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.picture.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.picture.destroy': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.languages.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.languages.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'language': ParamValue} }
    'projects.languages.default': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'language': ParamValue} }
  }
  GET: {
    'home': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'password_resets.create': { paramsTuple?: []; params?: {} }
    'password_resets.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'projects.export.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.translations.edit': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.history': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.discussions.index': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.edit': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.translations.index': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'admin.roles.create': { paramsTuple?: []; params?: {} }
    'admin.index': { paramsTuple?: []; params?: {} }
    'admin.invitations.link': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'projects.invitations.link': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'projects.index': { paramsTuple?: []; params?: {} }
    'projects.create': { paramsTuple?: []; params?: {} }
    'projects.show': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.settings': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
  }
  HEAD: {
    'home': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'password_resets.create': { paramsTuple?: []; params?: {} }
    'password_resets.edit': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'projects.export.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.translations.edit': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.history': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.discussions.index': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.create': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.edit': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.translations.index': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'admin.roles.create': { paramsTuple?: []; params?: {} }
    'admin.index': { paramsTuple?: []; params?: {} }
    'admin.invitations.link': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'projects.invitations.link': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'invitations.show': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'projects.index': { paramsTuple?: []; params?: {} }
    'projects.create': { paramsTuple?: []; params?: {} }
    'projects.show': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.settings': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
  }
  POST: {
    'session.store': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'password_resets.store': { paramsTuple?: []; params?: {} }
    'password_resets.update': { paramsTuple?: []; params?: {} }
    'projects.export.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.preview': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.import.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.translations.restore': { paramsTuple: [ParamValue,ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue,'versionId': ParamValue} }
    'projects.keys.translations.review': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.approve': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.translations.requestChanges': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.discussions.store': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.discussions.reply': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'threadId': ParamValue} }
    'projects.keys.discussions.resolve': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'threadId': ParamValue} }
    'projects.keys.discussions.reopen': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'threadId': ParamValue} }
    'projects.keys.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.keys.archive': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.keys.restore': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'admin.roles.store': { paramsTuple?: []; params?: {} }
    'admin.invitations.store': { paramsTuple?: []; params?: {} }
    'admin.invitations.resend': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'projects.invitations.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.invitations.resend': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'invitations.accept': { paramsTuple: [ParamValue]; params: {'token': ParamValue} }
    'projects.store': { paramsTuple?: []; params?: {} }
    'projects.picture.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.languages.store': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
  }
  PUT: {
    'projects.keys.translations.update': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue,'language': ParamValue} }
    'projects.keys.update': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'admin.memberships.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'projects.memberships.update': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.update': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.languages.default': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'language': ParamValue} }
  }
  DELETE: {
    'projects.keys.trash': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'admin.roles.destroy': { paramsTuple: [ParamValue]; params: {'slug': ParamValue} }
    'admin.invitations.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.memberships.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'projects.invitations.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.memberships.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'id': ParamValue} }
    'projects.picture.destroy': { paramsTuple: [ParamValue]; params: {'projectId': ParamValue} }
    'projects.languages.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'projectId': ParamValue,'language': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}