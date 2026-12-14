import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    // Tests read a small, frozen slice of the data, so they don't change when the pipeline is re-run.
    env: { CX_DATA_DIR: fileURLToPath(new URL("./tests/fixtures/data", import.meta.url)) },
  },
});
