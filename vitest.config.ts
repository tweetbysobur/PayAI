import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `import "server-only"` throws outside a Next server bundle. In unit tests
      // we exercise pure logic from those modules, so stub it out to a no-op.
      "server-only": path.resolve(__dirname, "test/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    // Automations are switched off in maintenance.ts at times; their tests aren't.
    env: { PAYAI_TEST_AUTOMATIONS: "on" },
    include: ["test/**/*.test.ts"],
  },
});
