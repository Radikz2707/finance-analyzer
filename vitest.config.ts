import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: {
      NODE_ENV: 'test',
    },
    // 🎯 ИСПРАВЛЕНО: Vitest будет искать тесты и в src/, и в нашей защищенной gulp/tests/
    include: [
      'src/**/*.{test,spec}.{js,ts}',
      'gulp/tests/**/*.{test,spec}.{js,ts}',
      'scripts/**/*.{test,spec}.{js,ts}',
      'desktop/**/*.{test,spec}.{js,ts}',
      'fixtures/**/*.test.{js,ts}',
    ],
    // Бенчмарки (.bench.ts) — не тесты: исключаем явно, чтобы они не попали
    // в основной прогон даже при расширении include.
    exclude: ['**/*.bench.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src/js'),
      '@components': path.resolve(import.meta.dirname, './src/components'),
      '@fixtures': path.resolve(import.meta.dirname, './fixtures'),
    },
  },
});
