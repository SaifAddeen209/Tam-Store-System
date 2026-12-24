import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: { alias: { "@": at("./src"), "server-only": at("./tests/empty.ts") } },
  test: {
    include: ["tests/*.test.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/tam_test",
      ORDER_LINK_SECRET: "test-secret-test-secret-test-secret",
    },
  },
});
