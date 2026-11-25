// Behaviour fixes from the audit: plan limit and auto-check (EXT-10), one check at a time (EXT-16),
// keyboard (EXT-20), an extension that went away (EXT-12), and the empty
// card's words when auto-check is off. Input methods (EXT-21): check.spec.ts.
import { PAGES, expect, test } from "./fixtures";
import { calls, marks, panel, pill, setSettings, signIn } from "./helpers";

const CHECK = "/v1/grammar/check-v2";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

test("after the words run out, auto-check stops until the pill is clicked (EXT-10)", async ({ context, worker }) => {
  await signIn(worker);
  await setSettings(worker, { autoCheck: true });
  await fetch(`${PAGES}/__reset?planLimit=1`);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await page.keyboard.type("Hello wrld here.");
  await expect.poll(async () => (await calls(CHECK)).length, { timeout: 10_000 }).toBe(1);
  await page.keyboard.type(" And more words.");
  await page.waitForTimeout(5600); // past the 5 s auto-check pause
  expect(await calls(CHECK)).toHaveLength(1);
  // The plan card opened by itself; the first click closes it, the next one checks.
  await expect(panel(page)).toBeVisible();
  await pill(page).click();
  await expect(panel(page)).toHaveCount(0);
  await pill(page).click();
  await expect.poll(async () => (await calls(CHECK)).length).toBe(2);
});

test("only one check is in flight at a time; the newest text wins (EXT-16)", async ({ context, worker }) => {
  await signIn(worker);
  await fetch(`${PAGES}/__reset?delayMs=1200`);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await page.keyboard.type("Hello there friend.");
  await pill(page).click();
  await page.keyboard.type(" Teh wrld.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(1, { timeout: 8000 });
  const stats = (await (await fetch(`${PAGES}/__stats`)).json()) as { maxInflight: number };
  expect(stats.maxInflight).toBe(1);
  const sent = (await calls(CHECK)).map((c) => (c.body as { text: string }).text);
  expect(sent[sent.length - 1]).toBe("Hello there friend. Teh wrld.");
});

test("See plans is a button the keyboard reaches (EXT-20)", async ({ context, worker }) => {
  await signIn(worker);
  await fetch(`${PAGES}/__reset?planLimit=1`);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  await page.locator("#t").click();
  await page.keyboard.type("Hello wrld, teh cat.");
  await pill(page).click();
  const plans = panel(page).getByRole("button", { name: "See plans" });
  await expect(plans).toBeVisible();
  const opened = context.waitForEvent("page");
  await plans.focus();
  await page.keyboard.press("Enter");
  const site = await opened;
  expect(site.url()).toContain("#pricing");
});

test("the pill opened with the keyboard moves focus into the card; Escape goes back to the field (EXT-20)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await page.keyboard.type("Hello wrld, teh cat.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(2);
  await pill(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator("button:focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(t).toBeFocused();
});

test("with auto-check off, the empty card does not promise to check as you go", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  await page.locator("#t").click();
  await page.keyboard.type("Hello world here.");
  await pill(page).click();
  await expect.poll(async () => (await calls(CHECK)).length).toBe(1);
  await pill(page).click();
  await expect(panel(page)).toContainText("No suggestions. Click the pill to check again after you write more.");
  await expect(panel(page)).not.toContainText("checks as you go");
});

test("after the extension is reloaded, the old page says to reload it and then removes its overlay (EXT-12)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await page.keyboard.type("Hello wrld here.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(1);
  await worker.evaluate(() => (globalThis as unknown as { chrome: typeof chrome }).chrome.runtime.reload()).catch(() => undefined);
  await page.waitForTimeout(500);
  await t.click();
  await page.keyboard.type(" More");
  await expect(panel(page)).toContainText("Reload the page to use it here.");
  await expect(marks(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(page.locator("yigly-overlay")).toHaveCount(0);
});
