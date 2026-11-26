import { test as base, chromium, type BrowserContext, type Worker } from "@playwright/test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { e2ePort } from "./port";

// Built by tests/e2e/build.mjs (npm run e2e) against the mock backend in serve.mjs.
const extensionPath = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", ".output-e2e", "chrome-mv3");

export const PAGES = `http://127.0.0.1:${e2ePort()}`;

// Loads the built extension. Run `npm run build` first (the gate does).
export const test = base.extend<{ context: BrowserContext; worker: Worker; extensionId: string }>({
  context: async ({}, use) => {
    if (!existsSync(join(extensionPath, "manifest.json"))) {
      throw new Error("Extension not built: run `npm run build` before `npm run e2e`.");
    }
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker");
    await use(sw);
  },
  extensionId: async ({ worker }, use) => {
    await use(new URL(worker.url()).host);
  },
});

export const expect = test.expect;
