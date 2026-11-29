import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Same alias as astro.config.mjs, so site code that imports "@shared/..." can be tested.
  resolve: { alias: { "@shared": fileURLToPath(new URL("./packages/shared", import.meta.url)) } },
  test: { include: ["packages/**/*.test.ts", "api/**/*.test.ts", "src/**/*.test.ts", "scripts/**/*.test.mjs"], environment: "node" },
});
