import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['test/soak.ts'], testTimeout: 900_000, hookTimeout: 180_000 },
});
