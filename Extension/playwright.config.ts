import { defineConfig } from "@playwright/test";

// End-to-end tests load the built extension (.output/chrome-mv3) into Playwright's bundled
// Chromium and open local fixture pages. No real network: the backend is mocked in each test.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { trace: "retain-on-failure" },
  webServer: {
    command: "node tests/e2e/serve.mjs",
    port: 4321,
    reuseExistingServer: !process.env.CI,
  },
});
