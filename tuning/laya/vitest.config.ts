import { defineConfig } from "vitest/config";

export default defineConfig({
  // Grammar B's contract test takes 3 to 3.4 s, which is too close to the 5 s default under load.
  test: { name: "laya-tuning", include: ["test/**/*.test.ts"], testTimeout: 30000 },
});
