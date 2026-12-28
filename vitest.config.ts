import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,mjs}'],
    coverage: {
      provider: 'v8',
      include: ['logic/**/*.mjs'],
      reporter: ['text-summary', 'text'],
      thresholds: {
        'logic/**': { lines: 80, branches: 80, functions: 80, statements: 80 },
      },
    },
  },
});
