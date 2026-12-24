import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/db/**/*.test.ts", "tests/e2e/**/*.test.ts", "tests/admin/**/*.test.ts"],
    exclude: ["node_modules/**"],
  },
});
