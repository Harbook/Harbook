import { defineConfig, devices } from "@playwright/test";

/**
 * CHANGE (ci): ROOT FIX — without a config, Playwright's default testMatch
 * swept the whole repo and picked up tests/unit/*.test.ts (Vitest suites),
 * then crashed with "Vitest cannot be imported in a CommonJS module".
 * testDir now scopes Playwright to tests/e2e ONLY; Vitest owns tests/unit.
 */
const baseURL = process.env.BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Local runs get HTML; CI workflows override with --reporter=html,json.
  reporter: [["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // Workflows install chromium only — keep a single matching project.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
