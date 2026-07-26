import { defineConfig } from "vitest/config";

// Integration tests require a running local Supabase stack (`pnpm db:start`).
export default defineConfig({
  test: {
    globals: true,
    include: ["integration/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
