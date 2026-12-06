import '@adonisjs/inertia/types'

import type React from 'react'
import type { Prettify } from '@adonisjs/core/types/common'

type ExtractProps<T> =
  T extends React.FC<infer Props>
    ? Prettify<Omit<Props, 'children'>>
    : T extends React.Component<infer Props>
      ? Prettify<Omit<Props, 'children'>>
      : never

declare module '@adonisjs/inertia/types' {
  export interface InertiaPages {
    'admin/index': ExtractProps<(typeof import('../../inertia/pages/admin/index.tsx'))['default']>
    'admin/roles/create': ExtractProps<(typeof import('../../inertia/pages/admin/roles/create.tsx'))['default']>
    'auth/forgot-password': ExtractProps<(typeof import('../../inertia/pages/auth/forgot-password.tsx'))['default']>
    'auth/login': ExtractProps<(typeof import('../../inertia/pages/auth/login.tsx'))['default']>
    'auth/reset-password': ExtractProps<(typeof import('../../inertia/pages/auth/reset-password.tsx'))['default']>
    'errors/not_found': ExtractProps<(typeof import('../../inertia/pages/errors/not_found.tsx'))['default']>
    'errors/server_error': ExtractProps<(typeof import('../../inertia/pages/errors/server_error.tsx'))['default']>
    'invitations/invalid': ExtractProps<(typeof import('../../inertia/pages/invitations/invalid.tsx'))['default']>
    'invitations/show': ExtractProps<(typeof import('../../inertia/pages/invitations/show.tsx'))['default']>
    'projects/create': ExtractProps<(typeof import('../../inertia/pages/projects/create.tsx'))['default']>
    'projects/export': ExtractProps<(typeof import('../../inertia/pages/projects/export.tsx'))['default']>
    'projects/import': ExtractProps<(typeof import('../../inertia/pages/projects/import.tsx'))['default']>
    'projects/index': ExtractProps<(typeof import('../../inertia/pages/projects/index.tsx'))['default']>
    'projects/keys/create': ExtractProps<(typeof import('../../inertia/pages/projects/keys/create.tsx'))['default']>
    'projects/keys/edit': ExtractProps<(typeof import('../../inertia/pages/projects/keys/edit.tsx'))['default']>
    'projects/settings': ExtractProps<(typeof import('../../inertia/pages/projects/settings.tsx'))['default']>
    'projects/show': ExtractProps<(typeof import('../../inertia/pages/projects/show.tsx'))['default']>
    'projects/translations/edit': ExtractProps<(typeof import('../../inertia/pages/projects/translations/edit.tsx'))['default']>
    'projects/translations/index': ExtractProps<(typeof import('../../inertia/pages/projects/translations/index.tsx'))['default']>
  }
}
