import { defineConfig } from "vitest/config";

/**
 * B6 unit tests: pure helpers only (order pricing, earnings split,
 * public DTO mapping) — no MongoDB, Stripe, or network access, so the
 * suite runs anywhere (local + CI) with zero env/secrets.
 */
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
