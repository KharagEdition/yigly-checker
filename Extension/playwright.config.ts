import { defineConfig } from "@playwright/test";
import { e2ePort } from "./tests/e2e/port";

// End-to-end tests load the built extension (.output-e2e/chrome-mv3) into Playwright's bundled
// Chromium and open local fixture pages. No real network: the backend is mocked in each test.
//
// The mock server runs on the port the e2e build was made for (tests/e2e/port.ts). An existing
// server on that port is not reused, so a run never talks to another worktree's server (with other
// code and another request log): Playwright stops with "already used" instead. To reuse a server
// you started yourself (`node tests/e2e/serve.mjs <port>`), set YIGLY_E2E_REUSE=1.
const port = e2ePort();

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { trace: "retain-on-failure" },
  webServer: {
    command: `node tests/e2e/serve.mjs ${port}`,
    port,
    reuseExistingServer: !process.env.CI && process.env.YIGLY_E2E_REUSE === "1",
  },
});
