/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  home: typeof routes['home']
  session: {
    create: typeof routes['session.create']
    store: typeof routes['session.store']
    destroy: typeof routes['session.destroy']
  }
  passwordResets: {
    create: typeof routes['password_resets.create']
    store: typeof routes['password_resets.store']
    edit: typeof routes['password_resets.edit']
    update: typeof routes['password_resets.update']
  }
  projects: {
    export: {
      create: typeof routes['projects.export.create']
      store: typeof routes['projects.export.store']
    }
    import: {
      create: typeof routes['projects.import.create']
      preview: typeof routes['projects.import.preview']
      store: typeof routes['projects.import.store']
    }
    keys: {
      translations: {
        edit: typeof routes['projects.keys.translations.edit']
        history: typeof routes['projects.keys.translations.history']
        restore: typeof routes['projects.keys.translations.restore']
        review: typeof routes['projects.keys.translations.review']
        approve: typeof routes['projects.keys.translations.approve']
        requestChanges: typeof routes['projects.keys.translations.requestChanges']
        update: typeof routes['projects.keys.translations.update']
      }
      discussions: {
        index: typeof routes['projects.keys.discussions.index']
        store: typeof routes['projects.keys.discussions.store']
        reply: typeof routes['projects.keys.discussions.reply']
        resolve: typeof routes['projects.keys.discussions.resolve']
        reopen: typeof routes['projects.keys.discussions.reopen']
      }
      create: typeof routes['projects.keys.create']
      store: typeof routes['projects.keys.store']
      edit: typeof routes['projects.keys.edit']
      update: typeof routes['projects.keys.update']
      archive: typeof routes['projects.keys.archive']
      trash: typeof routes['projects.keys.trash']
      restore: typeof routes['projects.keys.restore']
    }
    translations: {
      index: typeof routes['projects.translations.index']
    }
    invitations: {
      store: typeof routes['projects.invitations.store']
      link: typeof routes['projects.invitations.link']
      resend: typeof routes['projects.invitations.resend']
      destroy: typeof routes['projects.invitations.destroy']
    }
    memberships: {
      update: typeof routes['projects.memberships.update']
      destroy: typeof routes['projects.memberships.destroy']
    }
    index: typeof routes['projects.index']
    store: typeof routes['projects.store']
    create: typeof routes['projects.create']
    show: typeof routes['projects.show']
    update: typeof routes['projects.update']
    settings: typeof routes['projects.settings']
    picture: {
      store: typeof routes['projects.picture.store']
      destroy: typeof routes['projects.picture.destroy']
    }
    languages: {
      store: typeof routes['projects.languages.store']
      destroy: typeof routes['projects.languages.destroy']
      default: typeof routes['projects.languages.default']
    }
  }
  admin: {
    roles: {
      create: typeof routes['admin.roles.create']
      store: typeof routes['admin.roles.store']
      destroy: typeof routes['admin.roles.destroy']
    }
    index: typeof routes['admin.index']
    invitations: {
      store: typeof routes['admin.invitations.store']
      link: typeof routes['admin.invitations.link']
      resend: typeof routes['admin.invitations.resend']
      destroy: typeof routes['admin.invitations.destroy']
    }
    memberships: {
      update: typeof routes['admin.memberships.update']
      destroy: typeof routes['admin.memberships.destroy']
    }
  }
  invitations: {
    show: typeof routes['invitations.show']
    accept: typeof routes['invitations.accept']
  }
}
