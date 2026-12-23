/* eslint-disable prettier/prettier */
/// <reference path="../manifest.d.ts" />

import type { ExtractBody, ExtractErrorResponse, ExtractQuery, ExtractQueryForGet, ExtractRawResponse, ExtractResponse, Method, PathWithRegistry, PatternsByMethod, RouteWithRegistry } from '@tuyau/core/types'
import type { InferInput, SimpleError } from '@vinejs/vine/types'
import type { routes } from './index.ts'

export type ParamValue = string | number | bigint | boolean

export interface Registry {
  'home': {
    methods: ["GET","HEAD"]
    pattern: '/'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: unknown
      errorResponse: unknown
      rawResponse: ExtractRawResponse<unknown>
    }
  }
  'session.create': {
    methods: ["GET","HEAD"]
    pattern: '/login'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['create']>>>
    }
  }
  'session.store': {
    methods: ["POST"]
    pattern: '/login'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/auth/validators/user').loginValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#app/auth/validators/user').loginValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'session.destroy': {
    methods: ["POST"]
    pattern: '/logout'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/session_controller').default['destroy']>>>
    }
  }
  'password_resets.create': {
    methods: ["GET","HEAD"]
    pattern: '/forgot-password'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['create']>>>
    }
  }
  'password_resets.store': {
    methods: ["POST"]
    pattern: '/forgot-password'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/auth/validators/user').forgotPasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#app/auth/validators/user').forgotPasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'password_resets.edit': {
    methods: ["GET","HEAD"]
    pattern: '/reset-password/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['edit']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['edit']>>>
    }
  }
  'password_resets.update': {
    methods: ["POST"]
    pattern: '/reset-password'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/auth/validators/user').resetPasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#app/auth/validators/user').resetPasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/auth/controllers/password_resets_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.export.create': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/export'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#app/source_items/validators/translations').indexTranslationsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/exports_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/exports_controller').default['create']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/exports_controller').default['create']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.export.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/export'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/export').exportTranslationsValidator)>>
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/export').exportTranslationsValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/exports_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/exports_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/exports_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.import.create': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/import'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['create']>>>
    }
  }
  'projects.import.preview': {
    methods: ["POST"]
    pattern: '/projects/:projectId/import/preview'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['preview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['preview']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['preview']>>>
    }
  }
  'projects.import.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/import'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['store']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/imports_controller').default['store']>>>
    }
  }
  'projects.keys.translations.edit': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/keys/:id/translations/:language/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['edit']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['edit']>>>
    }
  }
  'projects.keys.translations.history': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/keys/:id/translations/:language/history'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue }
      query: {}
      response: unknown
      errorResponse: unknown
      rawResponse: ExtractRawResponse<unknown>
    }
  }
  'projects.keys.translations.restore': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/translations/:language/history/:versionId/restore'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue; versionId: ParamValue }
      query: {}
      response: unknown
      errorResponse: unknown
      rawResponse: ExtractRawResponse<unknown>
    }
  }
  'projects.keys.translations.review': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/translations/:language/review'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['review']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['review']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['review']>>>
    }
  }
  'projects.keys.translations.approve': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/translations/:language/approve'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['approve']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['approve']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['approve']>>>
    }
  }
  'projects.keys.translations.requestChanges': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/translations/:language/request-changes'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['requestChanges']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['requestChanges']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/translation_reviews_controller').default['requestChanges']>>>
    }
  }
  'projects.keys.translations.update': {
    methods: ["PUT"]
    pattern: '/projects/:projectId/keys/:id/translations/:language'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/translations').editorVersionValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').updateSourceTextValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').updateTranslationValidator)>>
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; language: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/translations').editorVersionValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').updateSourceTextValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').updateTranslationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.discussions.index': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/keys/:id/discussions'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#app/source_items/validators/discussions').discussionScopeValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.discussions.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/discussions'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/discussions').createDiscussionValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/discussions').createDiscussionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.discussions.reply': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/discussions/:threadId/replies'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/discussions').replyValidator)>>
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; threadId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/discussions').replyValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['reply']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['reply']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['reply']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.discussions.resolve': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/discussions/:threadId/resolve'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; threadId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['resolve']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['resolve']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['resolve']>>>
    }
  }
  'projects.keys.discussions.reopen': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/discussions/:threadId/reopen'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue; threadId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['reopen']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['reopen']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/discussions_controller').default['reopen']>>>
    }
  }
  'projects.keys.create': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/keys/create'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['create']>>>
    }
  }
  'projects.keys.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/keys').createKeyValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').editorSourceValidator)>>
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/keys').createKeyValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').editorSourceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.edit': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/keys/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['edit']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['edit']>>>
    }
  }
  'projects.keys.update': {
    methods: ["PUT"]
    pattern: '/projects/:projectId/keys/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/keys').updateKeyValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').editorVersionValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/keys').updateKeyValidator)>|InferInput<(typeof import('#app/source_items/validators/translations').editorVersionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.archive': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/archive'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/source_items/validators/keys').archiveKeyValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/source_items/validators/keys').archiveKeyValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['archive']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['archive']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['archive']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.keys.trash': {
    methods: ["DELETE"]
    pattern: '/projects/:projectId/keys/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['trash']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['trash']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['trash']>>>
    }
  }
  'projects.keys.restore': {
    methods: ["POST"]
    pattern: '/projects/:projectId/keys/:id/restore'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['restore']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['restore']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/keys_controller').default['restore']>>>
    }
  }
  'projects.translations.index': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/translations'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#app/source_items/validators/translations').editorCursorValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/source_items/controllers/translations_controller').default['index']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin.roles.create': {
    methods: ["GET","HEAD"]
    pattern: '/admin/roles/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['create']>>>
    }
  }
  'admin.roles.store': {
    methods: ["POST"]
    pattern: '/admin/roles'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/permissions/validators/roles').createRoleValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#app/permissions/validators/roles').createRoleValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin.roles.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/roles/:slug'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { slug: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/permissions/controllers/roles_controller').default['destroy']>>>
    }
  }
  'admin.index': {
    methods: ["GET","HEAD"]
    pattern: '/admin'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/admin_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/admin_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/admin_controller').default['index']>>>
    }
  }
  'admin.invitations.store': {
    methods: ["POST"]
    pattern: '/admin/invitations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/memberships/validators/memberships').inviteMemberValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#app/memberships/validators/memberships').inviteMemberValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin.invitations.link': {
    methods: ["GET","HEAD"]
    pattern: '/admin/invitations/:id/link'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['link']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['link']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['link']>>>
    }
  }
  'admin.invitations.resend': {
    methods: ["POST"]
    pattern: '/admin/invitations/:id/resend'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['resend']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['resend']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['resend']>>>
    }
  }
  'admin.invitations.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/invitations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['destroy']>>>
    }
  }
  'admin.memberships.update': {
    methods: ["PUT"]
    pattern: '/admin/memberships/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/memberships/validators/memberships').updateMembershipValidator)>>
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/memberships/validators/memberships').updateMembershipValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'admin.memberships.destroy': {
    methods: ["DELETE"]
    pattern: '/admin/memberships/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['destroy']>>>
    }
  }
  'projects.invitations.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/invitations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/memberships/validators/memberships').inviteMemberValidator)>>
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/memberships/validators/memberships').inviteMemberValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.invitations.link': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/invitations/:id/link'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['link']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['link']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['link']>>>
    }
  }
  'projects.invitations.resend': {
    methods: ["POST"]
    pattern: '/projects/:projectId/invitations/:id/resend'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['resend']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['resend']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['resend']>>>
    }
  }
  'projects.invitations.destroy': {
    methods: ["DELETE"]
    pattern: '/projects/:projectId/invitations/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitations_controller').default['destroy']>>>
    }
  }
  'projects.memberships.update': {
    methods: ["PUT"]
    pattern: '/projects/:projectId/memberships/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/memberships/validators/memberships').updateMembershipValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/memberships/validators/memberships').updateMembershipValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.memberships.destroy': {
    methods: ["DELETE"]
    pattern: '/projects/:projectId/memberships/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/memberships_controller').default['destroy']>>>
    }
  }
  'invitations.show': {
    methods: ["GET","HEAD"]
    pattern: '/invitations/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitation_acceptance_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitation_acceptance_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitation_acceptance_controller').default['show']>>>
    }
  }
  'invitations.accept': {
    methods: ["POST"]
    pattern: '/invitations/:token/accept'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitation_acceptance_controller').default['accept']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitation_acceptance_controller').default['accept']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/memberships/controllers/invitation_acceptance_controller').default['accept']>>>
    }
  }
  'projects.index': {
    methods: ["GET","HEAD"]
    pattern: '/projects'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['index']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['index']>>>
    }
  }
  'projects.store': {
    methods: ["POST"]
    pattern: '/projects'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/projects/validators/projects').createProjectValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#app/projects/validators/projects').createProjectValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.create': {
    methods: ["GET","HEAD"]
    pattern: '/projects/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['create']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['create']>>>
    }
  }
  'projects.show': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['show']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['show']>>>
    }
  }
  'projects.update': {
    methods: ["PUT"]
    pattern: '/projects/:projectId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/projects/validators/projects').updateProjectValidator)>>
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/projects/validators/projects').updateProjectValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.settings': {
    methods: ["GET","HEAD"]
    pattern: '/projects/:projectId/settings'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['settings']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['settings']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/projects_controller').default['settings']>>>
    }
  }
  'projects.picture.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/picture'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/projects/validators/project_picture').uploadProjectPictureValidator)>>
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/projects/validators/project_picture').uploadProjectPictureValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/project_pictures_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/project_pictures_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/project_pictures_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.picture.destroy': {
    methods: ["DELETE"]
    pattern: '/projects/:projectId/picture'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/project_pictures_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/project_pictures_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/project_pictures_controller').default['destroy']>>>
    }
  }
  'projects.languages.store': {
    methods: ["POST"]
    pattern: '/projects/:projectId/languages'
    types: {
      body: ExtractBody<InferInput<(typeof import('#app/projects/validators/project_language').addProjectLanguageValidator)>>
      paramsTuple: [ParamValue]
      params: { projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#app/projects/validators/project_language').addProjectLanguageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.languages.destroy': {
    methods: ["DELETE"]
    pattern: '/projects/:projectId/languages/:language'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; language: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['destroy']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['destroy']>>>
    }
  }
  'projects.languages.default': {
    methods: ["PUT"]
    pattern: '/projects/:projectId/languages/:language/default'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { projectId: ParamValue; language: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['setDefault']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['setDefault']>>>
      rawResponse: ExtractRawResponse<Awaited<ReturnType<import('#app/projects/controllers/project_languages_controller').default['setDefault']>>>
    }
  }
}

export namespace Route {
  export type Request<Name extends keyof typeof routes> = RouteWithRegistry.Request<typeof routes, Name>
  export type Response<Name extends keyof typeof routes> = RouteWithRegistry.Response<typeof routes, Name>
  export type Params<Name extends keyof typeof routes> = RouteWithRegistry.Params<typeof routes, Name>
  export type Body<Name extends keyof typeof routes> = RouteWithRegistry.Body<typeof routes, Name>
  export type Query<Name extends keyof typeof routes> = RouteWithRegistry.Query<typeof routes, Name>
  export type Error<Name extends keyof typeof routes> = RouteWithRegistry.Error<typeof routes, Name>
}

export namespace Path {
  export type Request<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Request<typeof routes, M, P>
  export type Response<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Response<typeof routes, M, P>
  export type Params<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Params<typeof routes, M, P>
  export type Body<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Body<typeof routes, M, P>
  export type Query<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Query<typeof routes, M, P>
  export type Error<M extends Method, P extends PatternsByMethod<typeof routes, M>> =
    PathWithRegistry.Error<typeof routes, M, P>
}
