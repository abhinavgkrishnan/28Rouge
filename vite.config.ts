/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  test: {
    include: ['src/test/**/*.test.ts'],
    globals: true,
    environment: 'node',
  },
});
