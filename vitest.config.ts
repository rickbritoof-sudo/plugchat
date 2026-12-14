import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 120_000,
    // Booting an in-memory PGlite in beforeEach takes a few seconds; the whole migration
    // set on a cold worker takes twenty. Under a full parallel run both the hook and the
    // test body inherit that wait, and the default reports a flake that has nothing to do
    // with the code under test. A pure string match measured 2.3 s alone and 30 s+ at six
    // files deep, which is contention, not slowness.
    hookTimeout: 120_000,
  },
})
