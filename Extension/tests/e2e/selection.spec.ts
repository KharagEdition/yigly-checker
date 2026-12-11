// Selection assist (docs/engineering/SELECTION-ASSIST.md §1, §4.3, §6 phase 3) against the local mock
// backend in serve.mjs: never production. Screenshots go to .e2e-shots/selection-assist/ (Playwright
// empties test-results/ on every run).
import type { Locator, Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { PAGES, expect, test } from "./fixtures";
import { log, overlay, setSettings, signIn } from "./helpers";

const SHOTS = join(".e2e-shots", "selection-assist");
mkdirSync(SHOTS, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

const TEXT = "Keep this. Hello wrld, teh cat is here. Keep that.";
const PICK = "Hello wrld, teh cat is here.";

const button = (page: Page) => overlay(page).locator(".sel-btn");
const popup = (page: Page) => overlay(page).locator(".sel-pop");
const tab = (page: Page, name: string) => popup(page).getByRole("tab", { name });
const apiCalls = async () => (await log()).filter((c) => c.path.startsWith("/v1/"));

async function reset(params: Record<string, string> = {}) {
  await fetch(`${PAGES}/__reset?${new URLSearchParams(params).toString()}`);
}

/** Selects [start, end) of a textarea as the user would with Shift+arrows (forwards). */
async function selectInTextarea(t: Locator, start: number, end: number) {
  await t.evaluate((el: HTMLTextAreaElement, at: number) => el.setSelectionRange(at, at), start);
  for (let i = 0; i < end - start; i++) await t.press("Shift+ArrowRight");
}

/** Selects [start, end) of the contenteditable's text (one text node, as typed). */
async function selectInEditable(ce: Locator, start: number, end: number) {
  await ce.evaluate(
    (el, [s, e]) => {
      const node = el.firstChild as Text;
      document.getSelection()!.setBaseAndExtent(node, s!, node, e!);
    },
    [start, end],
  );
}

async function textareaWith(page: Page, text = TEXT) {
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.fill(text);
  return t;
}

async function editableWith(page: Page, text = TEXT) {
  await page.goto(`${PAGES}/contenteditable.html`);
  const ce = page.locator("#ce");
  await ce.click();
  await ce.pressSequentially(text);
  return ce;
}

test.describe("Premium: the whole flow", () => {
  test.beforeEach(() => reset({ plan: "premium" }));

  test("textarea: select → button → Fix → Accept all → Translate → Replace → Undo; nothing sent before the click", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInTextarea(t, start, start + PICK.length);
    await expect(button(page)).toBeVisible();
    await shot(page, "01-textarea-button");
    // The selection alone sends nothing at all.
    expect(await apiCalls()).toEqual([]);

    await button(page).click();
    await expect(popup(page)).toBeVisible();
    await expect(popup(page).locator(".card")).toHaveCount(2);
    await shot(page, "02-textarea-fix");
    const checks = (await apiCalls()).filter((c) => c.path === "/v1/grammar/check-v2");
    expect(checks.map((c) => c.body)).toEqual([{ text: TEXT, language: "auto", selection: { start, end: start + PICK.length } }]);
    // The plan was read without any text.
    expect((await apiCalls()).filter((c) => c.path === "/v1/user/quota").every((c) => c.method === "GET" && c.body === null)).toBe(true);

    await popup(page).getByRole("button", { name: "Accept all 2" }).click();
    await expect(t).toHaveValue("Keep this. Hello world, the cat is here. Keep that.");
    await expect(popup(page)).toContainText("Applied.");
    await shot(page, "03-textarea-applied");

    await tab(page, "Translate").click();
    await popup(page).getByRole("button", { name: "Translate", exact: true }).click();
    await expect(popup(page).locator(".version")).toHaveText("བཀྲ་ཤིས་བདེ་ལེགས།");
    // The Tibetan translation uses the bundled font, though the UI and the selection are English.
    await expect.poll(() => popup(page).locator(".version").first().evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?f[0-9a-f]{16}"?,/);
    const translate = (await apiCalls()).filter((c) => c.path === "/v1/translation/translate");
    // Translate works on the fixed text that Accept all wrote, not the old selection.
    expect(translate.map((c) => c.body)).toEqual([{ text: "Hello world, the cat is here.", sourceLang: "auto", targetLang: "tibetan" }]);
    await shot(page, "04-textarea-translate");
    // All languages: the search field takes the typing (the page's text is untouched), a pick translates.
    const search = popup(page).getByPlaceholder("Search 95 languages…");
    await search.click();
    await search.pressSequentially("japan");
    await expect(t).toHaveValue("Keep this. Hello world, the cat is here. Keep that.");
    await shot(page, "04b-textarea-language-list");
    await popup(page).locator(".lang-row").first().click();
    await expect(popup(page).locator(".version")).toHaveText("[japanese] Hello world, the cat is here.");
    await expect(popup(page).getByRole("button", { name: "Japanese", exact: true })).toHaveAttribute("aria-pressed", "true");
    await popup(page).getByRole("button", { name: "Replace" }).click();
    await expect(t).toHaveValue("Keep this. [japanese] Hello world, the cat is here. Keep that.");

    await popup(page).getByRole("button", { name: "Undo" }).click();
    await expect(t).toHaveValue("Keep this. Hello world, the cat is here. Keep that.");
    await tab(page, "Fix").click();
    await popup(page).getByRole("button", { name: "Undo" }).click();
    await expect(t).toHaveValue(TEXT);
    await shot(page, "05-textarea-undone");
  });

  test("contenteditable, dark page: the language search takes the typing, the page's text stays, Replace still works", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/dark.html`);
    const ce = page.locator("#ce");
    await ce.click();
    await ce.pressSequentially(TEXT);
    const start = TEXT.indexOf(PICK);
    await selectInEditable(ce, start, start + PICK.length);
    await button(page).click();
    await expect(popup(page).locator(".card")).toHaveCount(2);
    await tab(page, "Translate").click();
    const search = popup(page).getByPlaceholder("Search 95 languages…");
    await search.click();
    await search.pressSequentially("ar");
    await expect(ce).toHaveText(TEXT); // not a key reached the editor
    await expect(popup(page).locator('.lang-native[dir="rtl"]').first()).toBeVisible();
    await shot(page, "13-dark-language-list");
    await popup(page).locator(".lang-row", { hasText: "Arabic" }).click();
    await expect(popup(page).locator(".version")).toHaveText(`[arabic] ${PICK}`);
    await popup(page).getByRole("button", { name: "Replace" }).click();
    await expect(ce).toHaveText(TEXT.replace(PICK, `[arabic] ${PICK}`));
  });

  test("contenteditable: select → button → Fix → Accept all → Translate → Replace → Undo", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const ce = await editableWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInEditable(ce, start, start + PICK.length);
    await expect(button(page)).toBeVisible();
    expect(await apiCalls()).toEqual([]);
    await shot(page, "06-editable-button");

    await button(page).click();
    await expect(popup(page).locator(".card")).toHaveCount(2);
    expect((await apiCalls()).filter((c) => c.path === "/v1/grammar/check-v2").map((c) => c.body)).toEqual([{ text: TEXT, language: "auto", selection: { start, end: start + PICK.length } }]);
    await popup(page).getByRole("button", { name: "Accept all 2" }).click();
    await expect(ce).toHaveText("Keep this. Hello world, the cat is here. Keep that.");
    await shot(page, "07-editable-applied");

    await tab(page, "Translate").click();
    await popup(page).getByRole("button", { name: "English" }).click();
    await expect(popup(page).locator(".version")).toHaveText("[english] Hello world, the cat is here.");
    await popup(page).getByRole("button", { name: "Replace" }).click();
    await expect(ce).toHaveText("Keep this. [english] Hello world, the cat is here. Keep that.");
    await popup(page).getByRole("button", { name: "Undo" }).click();
    await expect(ce).toHaveText("Keep this. Hello world, the cat is here. Keep that.");
    await shot(page, "08-editable-undone");
  });

  test("Humanize: the voices, the grown selection is sent, Replace", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page);
    // "ello wrld" cuts a word: the tools grow it to whole words before sending.
    const start = TEXT.indexOf("ello");
    await selectInTextarea(t, start, start + "ello wrld".length);
    await button(page).click();
    await tab(page, "Humanize").click();
    await popup(page).getByRole("button", { name: "Scholar" }).click();
    await expect(popup(page).locator(".version")).toHaveText("Human (scholar): Hello wrld");
    expect((await apiCalls()).filter((c) => c.path === "/v1/humanize").map((c) => c.body)).toEqual([{ text: "Hello wrld", voice: "scholar", language: "auto" }]);
    await shot(page, "09-humanize");
    await popup(page).getByRole("button", { name: "Replace" }).click();
    await expect(t).toHaveValue("Keep this. Human (scholar): Hello wrld, teh cat is here. Keep that.");
  });

  test("typing inside the selection marks it out of date; Check again", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInTextarea(t, start, start + PICK.length);
    await button(page).click();
    await expect(popup(page).locator(".card")).toHaveCount(2);
    await t.evaluate((el: HTMLTextAreaElement, at: number) => el.setSelectionRange(at, at), start + 5);
    await page.keyboard.type("o");
    await expect(popup(page)).toContainText("The text changed.");
    await shot(page, "10-out-of-date");
    await popup(page).getByRole("button", { name: "Check again" }).click();
    await expect(popup(page)).not.toContainText("The text changed.");
    await expect(popup(page).locator(".card")).toHaveCount(2);
  });

  test("past the fair-use limit: the time AI is back, and no See plans (web isFairUsePause)", async ({ context, worker }) => {
    const resetAt = "2026-12-09T18:40:00.000Z";
    await reset({ plan: "premium", fairUse: resetAt });
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInTextarea(t, start, start + PICK.length);
    await button(page).click();
    const time = await page.evaluate((at) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), resetAt);
    await expect(popup(page)).toContainText(`Fair-use limit for AI reached. AI is back at ${time}.`);
    await expect(popup(page).getByRole("button", { name: "See plans" })).toHaveCount(0);
    await tab(page, "Rewrite").click();
    await popup(page).getByRole("button", { name: "Formal" }).click();
    await expect(popup(page)).toContainText(`AI is back at ${time}.`);
    await expect(popup(page).getByRole("button", { name: "See plans" })).toHaveCount(0);
  });
});

test.describe("closing", () => {
  test.beforeEach(() => reset({ plan: "premium" }));

  async function opened(page: Page) {
    const t = await textareaWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInTextarea(t, start, start + PICK.length);
    await button(page).click();
    await expect(popup(page)).toBeVisible();
    return t;
  }

  test("Escape and ✕ close it; a click outside does not by default", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await opened(page);
    await page.mouse.click(700, 600);
    await expect(popup(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popup(page)).toHaveCount(0);

    await opened(page);
    await popup(page).getByRole("button", { name: "Close" }).click();
    await expect(popup(page)).toHaveCount(0);
  });

  test("with “Close when I click outside” on, a click outside closes it", async ({ context, worker }) => {
    await signIn(worker);
    await setSettings(worker, { closeSelectionPopupOnOutsideClick: true });
    const page = await context.newPage();
    await opened(page);
    await page.mouse.click(700, 600);
    await expect(popup(page)).toHaveCount(0);
  });
});

test.describe("Free and Starter", () => {
  test.beforeEach(() => reset({ plan: "free" }));

  test("the popup shows the upgrade view and no text is sent", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInTextarea(t, start, start + PICK.length);
    await button(page).click();
    await expect(popup(page)).toContainText("Selection assist is part of Premium.");
    await expect(tab(page, "Fix")).toBeDisabled();
    await expect(tab(page, "Humanize")).toBeDisabled();
    await expect(popup(page).getByRole("button", { name: "See plans" })).toBeVisible();
    await shot(page, "11-free-upgrade");
    // Only the plan was read; no text went anywhere.
    expect((await apiCalls()).map((c) => c.path)).toEqual(["/v1/user/quota"]);

    // Next time the button carries the crown.
    await popup(page).getByRole("button", { name: "Close" }).click();
    await selectInTextarea(t, 0, 9);
    await expect(button(page).locator(".sel-crown")).toBeVisible();
    await shot(page, "12-free-crown");
  });

  test("403 PREMIUM_REQUIRED (the plan changed) shows the upgrade view", async ({ context, worker }) => {
    await reset({ plan: "premium", gate: "1" });
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page);
    const start = TEXT.indexOf(PICK);
    await selectInTextarea(t, start, start + PICK.length);
    await button(page).click();
    await expect(popup(page)).toContainText("Selection assist is part of Premium.");
    expect((await apiCalls()).filter((c) => c.path === "/v1/grammar/check-v2")).toHaveLength(1);
  });
});

test.describe("where there is no button, nothing is sent", () => {
  test.beforeEach(() => reset({ plan: "premium" }));

  test("a password field and a card-number field", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    const pw = page.locator("#pw");
    await pw.click();
    await pw.fill("hunter2 secret words");
    await pw.evaluate((el: HTMLInputElement) => el.setSelectionRange(0, 12));
    const cc = page.locator("#cc");
    await cc.click();
    await cc.fill("4111 1111 1111 1111");
    await selectInTextarea(cc, 0, 9);
    await page.waitForTimeout(600);
    await expect(button(page)).toHaveCount(0);
    expect(await apiCalls()).toEqual([]);
  });

  test("a site the user turned off", async ({ context, worker }) => {
    await signIn(worker);
    await setSettings(worker, { offSites: ["127.0.0.1"] });
    const page = await context.newPage();
    const t = await textareaWith(page);
    await selectInTextarea(t, 11, 30);
    await page.waitForTimeout(600);
    await expect(button(page)).toHaveCount(0);
    expect(await apiCalls()).toEqual([]);
  });

  test("Yigly paused", async ({ context, worker }) => {
    await signIn(worker);
    await setSettings(worker, { paused: true });
    const page = await context.newPage();
    const ce = await editableWith(page);
    await selectInEditable(ce, 11, 30);
    await page.waitForTimeout(600);
    await expect(button(page)).toHaveCount(0);
    expect(await apiCalls()).toEqual([]);
  });

  test("a selection that is only spaces", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await textareaWith(page, "one      two");
    await selectInTextarea(t, 4, 8);
    await page.waitForTimeout(600);
    await expect(button(page)).toHaveCount(0);
  });
});
