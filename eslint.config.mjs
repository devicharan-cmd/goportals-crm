import { FlatCompat } from '@eslint/eslintrc'

const compat = new FlatCompat({ baseDirectory: import.meta.dirname })

const eslintConfig = [
  { ignores: ['**/.next/**', '**/.next-dev/**', '**/.next-playwright-*/**'] },
  ...compat.config({ extends: ['next/core-web-vitals'] }),
]

export default eslintConfig
