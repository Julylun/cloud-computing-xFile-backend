import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`.
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    env: {
      JWT_SECRET: 'test-jwt-secret-for-vitest-runs',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/test?sslmode=disable',
    },
  },
});
