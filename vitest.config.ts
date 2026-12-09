import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 30_000,
    // Booting an in-memory PGlite in beforeEach takes a few seconds; under a full
    // suite run the 10s default hook timeout expires and the run reports a flake.
    hookTimeout: 30_000,
  },
})
