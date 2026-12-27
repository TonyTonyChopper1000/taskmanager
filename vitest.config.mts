import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      // Needs `npm run db:start`. Files share one database, so they run one at a time.
      { extends: true, test: { name: "db", include: ["tests/db/**/*.test.ts"], testTimeout: 20_000, fileParallelism: false } },
    ],
  },
});
