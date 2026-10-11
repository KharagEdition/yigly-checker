import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**'] },
  {
    files: ['src/**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      // `declare global { namespace Express { ... } }` is the standard way to augment Request
      '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }],
      // Underscore prefix marks intentionally unused params (e.g. Express `_req`, `_next`)
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
