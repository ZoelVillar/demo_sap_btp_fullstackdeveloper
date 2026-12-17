// ESLint 9+ flat config.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: ['node_modules/**', 'gen/**', 'dist/**', '@cds-models/**', 'app/**', '*.sqlite'],
  },
  js.configs.recommended,
  {
    // Scope the typescript-eslint rule sets to .ts files explicitly: their
    // presets are not file-scoped by default, so without this they were
    // also applied (incorrectly) to plain .js/.mjs files.
    files: ['**/*.ts'],
    extends: [...tseslint.configs.recommended],
    rules: {
      // Plain `any` is expected at the CAP boundary until a typed
      // model/port narrows it.
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    // Plain Node.js scripts (config files, Claude Code hooks): declare the
    // Node globals manually to avoid adding the `globals` package as a new
    // dependency for a one-config need.
    files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        module: 'readonly',
        exports: 'writable',
        require: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        console: 'readonly',
        global: 'readonly',
        globalThis: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        URL: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
      },
    },
  },
  eslintConfigPrettier,
);
