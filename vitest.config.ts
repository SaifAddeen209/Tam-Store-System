import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: { alias: { "@": at("./src"), "server-only": at("./tests/empty.ts") } },
  test: {
    fileParallelism: false, // the files share one database
    include: ["tests/*.test.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/tam_test",
      CREDENTIALS_KEY: Buffer.alloc(32, 7).toString("base64"),
      TELEGRAM_BOT_TOKEN: "test",
      ORDER_LINK_SECRET: "test-secret-test-secret-test-secret",
    },
  },
});
