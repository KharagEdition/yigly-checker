import { PAGES, expect, test } from "./fixtures";

const log = async () => (await (await fetch(`${PAGES}/__log`)).json()) as { path: string; body: unknown; authorization: string | null }[];

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

test("sign in through the website page, then the popup shows the account", async ({ context, extensionId }) => {
  expect(extensionId).toBe("focjkdfkblkchdadpkcbcldapobfnpho");
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.getByRole("button", { name: "Sign in" })).toBeVisible();

  const opened = context.waitForEvent("page");
  await popup.getByRole("button", { name: "Sign in" }).click();
  const site = await opened;
  await site.waitForURL(/\/extension-signin\?state=[A-Za-z0-9_-]{43}$/);
  await expect(site.locator("#status")).toHaveText("ready");
  await site.getByRole("button", { name: "Sign in to the Yigly extension" }).click();
  await expect(site.locator("#status")).toHaveText("Signed in. You can close this tab.");

  const calls = await log();
  expect(calls.filter((c) => c.path === "/v1/auth/login").map((c) => c.body)).toEqual([{ firebaseToken: "firebase-ok" }]);

  const again = await context.newPage();
  await again.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(again.getByText("Tester", { exact: true })).toBeVisible();
  await expect(again.getByText("Plan: Free")).toBeVisible();
  await expect(again.getByText("Words used today: 120 of 5,000")).toBeVisible();
});

test("the sign-in state works once and a wrong state is refused", async ({ context, extensionId }) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const opened = context.waitForEvent("page");
  await popup.getByRole("button", { name: "Sign in" }).click();
  const site = await opened;
  await expect(site.locator("#status")).toHaveText("ready");
  const wrong = await site.evaluate(() => (window as unknown as { sendWrongState: () => Promise<{ ok: boolean } | null> }).sendWrongState());
  expect(wrong?.ok).toBe(false);
  await site.getByRole("button", { name: "Sign in to the Yigly extension" }).click();
  await expect(site.locator("#status")).toHaveText("Signed in. You can close this tab.");
  await site.reload();
  await expect(site.locator("#status")).toHaveText("not waiting");
  expect((await log()).filter((c) => c.path === "/v1/auth/login")).toHaveLength(1);
});

test("a page on another origin cannot reach the extension", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("http://localhost:4321/textarea.html");
  const hasRuntime = await page.evaluate(() => typeof (globalThis as { chrome?: { runtime?: { sendMessage?: unknown } } }).chrome?.runtime?.sendMessage);
  expect(hasRuntime).toBe("undefined");
});
