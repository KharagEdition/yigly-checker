// The basic check: Harper's WebAssembly in the real service worker, underlines without a server.
import { PAGES, expect, test } from "./fixtures";
import type { Worker } from "@playwright/test";
import { calls, log, marks, overlay, panel, pill, setSettings, signIn } from "./helpers";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

test("underlines common mistakes while signed out, with nothing sent to any server", async ({ context }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Tenzin has a apple and it is more better than mine.");

  await expect(marks(page)).toHaveCount(2, { timeout: 10_000 });
  await expect(overlay(page).locator(".mark.mark-basic")).toHaveCount(2); // dashed: not a full check's
  await expect(pill(page).locator(".pill-badge")).toHaveText("2");
  expect(await log()).toEqual([]); // no request to the backend

  // Hovering an underline opens its card, labelled as the basic check, with no "Wrong?" feedback.
  const first = (await marks(page).first().boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y);
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator(".basic")).toHaveText("Basic check");
  await expect(panel(page).locator(".link.right")).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Accept" }).click();
  await expect(t).toHaveValue("Tenzin has an apple and it is more better than mine.");
  await expect(marks(page)).toHaveCount(1);
  expect(await log()).toEqual([]);
});

/**
 * Records every request the service worker makes from now on (it is the only part of the extension
 * that may talk to a server), apart from reading the extension's own files.
 */
async function spyOnWorkerFetch(worker: Worker): Promise<() => Promise<string[]>> {
  await worker.evaluate(() => {
    const g = self as unknown as { __sent: string[]; fetch: typeof fetch };
    g.__sent = [];
    const real = g.fetch.bind(self);
    g.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith("chrome-extension://")) g.__sent.push(url);
      return real(input, init);
    };
  });
  return () => worker.evaluate(() => (self as unknown as { __sent: string[] }).__sent);
}

test("Tibetan: the rule engine underlines on this device, dashed, with no request sent", async ({ context, worker }) => {
  const sent = await spyOnWorkerFetch(worker);
  const page = await context.newPage();
  const fromPage: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(PAGES + "/textarea.html") && !r.url().startsWith("chrome-extension://")) fromPage.push(r.url());
  });
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  // A possible issue (གཀོན: the prefix is unsure) and a sure fix (སཀད → སྐད).
  await t.pressSequentially("ཁོ་གཀོན་པོ་རེད། ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག");

  await expect(marks(page)).toHaveCount(2, { timeout: 10_000 });
  await expect(overlay(page).locator(".mark.mark-basic")).toHaveCount(2); // drawn dashed: not an AI result
  await expect(overlay(page).locator(".mark.mark-basic.mark-style")).toHaveCount(1); // the possible issue

  // The sure fix's card is labelled as the basic check, with no "Wrong?" feedback link.
  const fix = (await overlay(page).locator(".mark.mark-basic:not(.mark-style)").boundingBox())!;
  await page.mouse.move(fix.x + fix.width / 2, fix.y);
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator(".basic")).toBeVisible();
  await expect(panel(page).locator(".link.right")).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Accept" }).click();
  await expect(t).toHaveValue("ཁོ་གཀོན་པོ་རེད། ཁོང་གི་བོད་སྐད་ཡག་པོ་འདུག");
  await expect(marks(page)).toHaveCount(1);

  // Nothing left the browser: no request from the worker, none from the page, none at the backend.
  await page.waitForTimeout(1000);
  expect(await sent()).toEqual([]);
  expect(fromPage).toEqual([]);
  expect(await log()).toEqual([]);
});

test("mixed text: each language goes to its own engine, on this device", async ({ context }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  // English mistakes ("a apple") and a Tibetan sure fix (སཀད → སྐད) in one text.
  await t.pressSequentially("I have a apple today. ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག He is more better than me.");
  // Issues are counted on the pill, not as underlines: an underline that a line break splits is drawn
  // once per line, and where lines break depends on the machine's fonts (the Linux runner drew 5
  // underlines for these 3 issues, 2026-12-09).
  await expect(pill(page).locator(".pill-badge")).toHaveText("3", { timeout: 10_000 });
  await expect(overlay(page).locator(".mark.mark-basic").first()).toBeVisible();
  await expect(overlay(page).locator(".mark:not(.mark-basic)")).toHaveCount(0); // every one dashed: the basic check's
  expect(await log()).toEqual([]);
});

test("leaves correct Tibetan with a name in English alone, and stays off when turned off", async ({ context, worker }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.fill("བཀྲ་ཤིས་བདེ་ལེགས། Google Docs.");
  await t.press("End");
  await page.waitForTimeout(1500);
  await expect(marks(page)).toHaveCount(0);

  await setSettings(worker, { basicCheck: false });
  await t.fill("");
  await t.pressSequentially("I have a apple today.");
  await page.waitForTimeout(1500);
  await expect(marks(page)).toHaveCount(0);
});

test("the full check replaces the basic underlines when the pill is clicked", async ({ context, worker }) => {
  await signIn(worker);
  const sent = await spyOnWorkerFetch(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld, it is more better.");
  // "more better" (a fix) and "wrld" (a misspelling, shown as a possible issue since 2026-11-30).
  await expect(overlay(page).locator(".mark.mark-basic")).toHaveCount(2, { timeout: 10_000 });
  expect(await calls("/v1/grammar/check-v2")).toHaveLength(0);
  await pill(page).click();
  // The mock server knows only "wrld": its answer is what the card now shows.
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");
  await expect(panel(page)).toContainText("world");
  await expect(panel(page).locator(".basic")).toHaveCount(0);
  await expect(overlay(page).locator(".mark.mark-basic")).toHaveCount(0); // the full check's line is solid
  expect(await calls("/v1/grammar/check-v2")).toHaveLength(1);
  // The spy the Tibetan test relies on does see the worker's requests.
  expect(await sent()).toContain(`${PAGES}/v1/grammar/check-v2`);
});
