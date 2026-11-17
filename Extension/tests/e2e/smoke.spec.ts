import { PAGES, expect, test } from "./fixtures";

test("the extension loads with only the permissions the plan allows", async ({ worker, extensionId }) => {
  expect(extensionId).toMatch(/^[a-p]{32}$/);
  const manifest = await worker.evaluate(() => (globalThis as unknown as { chrome: typeof chrome }).chrome.runtime.getManifest());
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.permissions).toEqual(["storage"]);
  expect(manifest.host_permissions).toHaveLength(1);
  expect(manifest.web_accessible_resources).toBeUndefined();
  // Plan §2: Chrome and Edge 121+ (audit EXT-23).
  expect(manifest.minimum_chrome_version).toBe("121");
  for (const p of ["tabs", "scripting", "activeTab", "cookies", "history", "webRequest", "identity"]) {
    expect(manifest.permissions).not.toContain(p);
  }
});

test("the content script runs on a local page", async ({ context }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  await expect(page.locator("#t")).toBeVisible();
});
