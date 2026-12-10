import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
    },
  },
  { files: ['tools/**', 'vitest.config.js', 'eslint.config.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['tests/**'], languageOptions: { globals: { ...globals.node } } },
  {
    // The hand-modelled flat imports the whole engine toolbox; unused names there are intentional.
    files: ['src/plans/*/furniture.js'],
    rules: { 'no-unused-vars': 'off' },
  },
];
