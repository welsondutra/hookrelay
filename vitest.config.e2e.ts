import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Every file boots the app against the same database and runs migrations, so keep them sequential.
    fileParallelism: false,
  },
});
