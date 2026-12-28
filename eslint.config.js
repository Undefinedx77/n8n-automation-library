// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'out/', '.port-source/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // Workflow JSON and payloads are data. The one place that runs code from a file is the
      // checker, which runs this repo's own generated Code nodes in node:vm (see its header).
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Scripts and tests run in Node. logic/ gets no Node globals on purpose: it is embedded in
    // n8n Code nodes, so lint fails if it reaches for process, require or the like.
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: { globals: { URL: 'readonly', console: 'readonly', process: 'readonly' } },
  },
);
