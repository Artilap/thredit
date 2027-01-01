import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/debug-*.test.ts'],
    environment: 'node',
  },
});
