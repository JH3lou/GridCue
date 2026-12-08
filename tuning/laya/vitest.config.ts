import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { name: "laya-tuning", include: ["test/**/*.test.ts"] },
});
