// Phase 6: per-site off, pause, live setting changes, the popup's site question, options page,
// Tibetan UI, bundled Tibetan font, dark pages.
import { PAGES, expect, test } from "./fixtures";
import { calls, getSettings, openedTab, panel, pill, setSettings, signIn } from "./helpers";

const CHECK = "/v1/grammar/check-v2";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

test("a site the user turned off gets no pill, and turning it back on works without a reload", async ({ context, worker }) => {
  await signIn(worker);
  await setSettings(worker, { offSites: ["127.0.0.1"] });
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld here.");
  await page.waitForTimeout(600);
  await expect(pill(page)).toHaveCount(0);

  await setSettings(worker, { offSites: [] });
  await expect(pill(page)).toBeVisible();
  await pill(page).click();
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");
});

test("pause hides the pill and underlines at once and stops auto-check", async ({ context, worker }) => {
  await signIn(worker);
  await setSettings(worker, { autoCheck: true });
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  await page.locator("#t").click();
  await page.keyboard.type("Hello wrld here.");
  await expect(pill(page)).toBeVisible();
  await setSettings(worker, { autoCheck: true, paused: true });
  await expect(pill(page)).toHaveCount(0);
  // The 5 s auto-check timer was cancelled (waits past it, so a timer still running would have fired).
  await page.waitForTimeout(5500);
  expect(await calls(CHECK)).toHaveLength(0);
  await page.keyboard.type(" More text.");
  await page.waitForTimeout(5500);
  expect(await calls(CHECK)).toHaveLength(0);
});

test("the top frame tells the popup which site the tab is on", async ({ context, worker }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  // The content script runs at document_idle and reads storage before it listens, so a message sent
  // right after the page loads can find no receiver yet. Ask until the top frame's listener answers
  // (that answer is the readiness signal); any other error fails the test at once.
  const ask = () =>
    worker.evaluate(async (url) => {
      const c = (globalThis as unknown as { chrome: typeof chrome }).chrome;
      const [tab] = await c.tabs.query({ url });
      if (tab?.id === undefined) return null;
      try {
        return await c.tabs.sendMessage(tab.id, { type: "yigly-site" }, { frameId: 0 });
      } catch (e) {
        if (String(e).includes("Receiving end does not exist")) return null;
        throw e;
      }
    }, `${PAGES}/textarea.html`);
  await expect.poll(ask, { timeout: 10_000 }).toEqual({ host: "127.0.0.1", blocked: null });
});

test("popup: the switch saves settings (and Settings opens the options page)", async ({ context, worker, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  // The popup is the active tab here, so there is no site switch; pause and auto-check are there.
  await expect(page.getByText("Yigly can't run on this page")).toBeVisible();
  await page.getByLabel("Pause Yigly everywhere").check();
  await expect.poll(() => getSettings(worker)).toMatchObject({ paused: true });
  const options = await openedTab(context, /options\.html/, () => page.getByRole("button", { name: "Settings" }).click());
  await expect(options).toHaveURL(/options\.html/);
});

test("options page: turn a site off, see it in the list, turn it back on", async ({ context, worker, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.getByLabel("Turn off on a site").fill("https://www.example.com/inbox");
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.locator(".sites")).toContainText("example.com");
  await expect.poll(() => getSettings(worker)).toMatchObject({ offSites: ["example.com"] });
  await page.getByRole("button", { name: "Turn Yigly back on for example.com" }).click();
  await expect.poll(() => getSettings(worker)).toMatchObject({ offSites: [] });
  // The built-in list is shown read-only.
  await expect(page.getByText("banking and payments")).toBeVisible();
});

test("Tibetan UI: the options language switch changes the page and the in-page card", async ({ context, worker, extensionId }) => {
  await signIn(worker);
  const opts = await context.newPage();
  await opts.goto(`chrome-extension://${extensionId}/options.html`);
  await opts.getByLabel("Language").selectOption("bo");
  await expect(opts.locator("html")).toHaveAttribute("lang", "bo");
  await expect(opts.locator("h1")).not.toHaveText("Yigly Checker settings");

  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  await page.locator("#t").click();
  await page.keyboard.type("Hello wrld here.");
  await pill(page).click();
  await pill(page).click();
  const accept = panel(page).locator(".card .btn.pri").first();
  await expect(accept).not.toHaveText("Accept");
  expect(await accept.textContent()).toMatch(/[ༀ-࿿]/);
});

test("a card with Tibetan loads the bundled Tibetan font (from the package, not the internet)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  const outside: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(PAGES) && !r.url().startsWith("chrome-extension:") && !r.url().startsWith("data:")) outside.push(r.url());
  });
  await page.goto(`${PAGES}/tibetan.html`);
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.unicodeRange.toUpperCase().includes("U+F00-FFF") && /^f[0-9a-f]{16}$/.test(f.family)))).toBe(false);
  await page.locator("#ce").click();
  await page.keyboard.insertText("ཡིག་གེ་འདི་ཡག་པོ་འདུག");
  await pill(page).click();
  await pill(page).click();
  await expect(panel(page)).toBeVisible();
  // Loaded under a random family name (security review L2): no fixed "Yigly" name for a page to find.
  await expect.poll(() => page.evaluate(() => [...document.fonts].some((f) => f.status === "loaded" && f.unicodeRange.toUpperCase().includes("U+F00-FFF") && /^f[0-9a-f]{16}$/.test(f.family)))).toBe(true);
  expect(await page.evaluate(() => [...document.fonts].some((f) => /yigly/i.test(f.family)))).toBe(false);
  // The card's Tibetan text uses it. Waited for: the card picks the font up on the next frame after the
  // font has loaded (controller boFace -> schedule -> requestAnimationFrame), not at the same moment.
  await expect
    .poll(() => panel(page).locator(".bo").first().evaluate((el) => getComputedStyle(el).fontFamily))
    .toMatch(/^"?f[0-9a-f]{16}"?,/);
  // docs/design/TIBETAN-TYPOGRAPHY.md: the same px as the Latin text around it (scale 1.0, at least
  // 14 px), line height 1.7 — not the old 1.35 em.
  const style = await panel(page).locator(".bo").first().evaluate((el) => {
    const s = getComputedStyle(el);
    const parent = getComputedStyle(el.parentElement!);
    return { size: parseFloat(s.fontSize), parent: parseFloat(parent.fontSize), line: parseFloat(s.lineHeight) / parseFloat(s.fontSize) };
  });
  expect(style.size).toBe(Math.max(style.parent, 14));
  expect(style.line).toBeCloseTo(1.7, 2);
  expect(outside).toEqual([]);
});

test("on a dark page the overlay is dark", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/dark.html`);
  await page.locator("#ce").click();
  await page.keyboard.type("Hello wrld here.");
  await pill(page).click();
  await pill(page).click();
  await expect(page.locator("yigly-overlay .root")).toHaveClass(/dark/);
  const bg = await panel(page).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe("rgb(23, 25, 29)");
});

test("on a light page the overlay is light, whatever the system setting", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${PAGES}/contenteditable.html`);
  await page.locator("#ce").click();
  await page.keyboard.type("Hello wrld here.");
  await pill(page).click();
  await pill(page).click();
  await expect(page.locator("yigly-overlay .root")).not.toHaveClass(/dark/);
});
