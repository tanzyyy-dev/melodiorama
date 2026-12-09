import { defineConfig } from 'vitest/config';

// GitHub Pages はリポジトリ名のサブパス (/melodiorama/) で配信される。
export default defineConfig({
  base: '/melodiorama/',
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
