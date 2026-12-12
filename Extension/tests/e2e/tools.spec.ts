// Phase 7: the card's Rewrite and Translate tabs, thumbs, "Wrong suggestion?" and the report form.
import type { Page } from "@playwright/test";
import { PAGES, expect, test } from "./fixtures";
import { calls, panel, pill, signIn } from "./helpers";

const TEXT = "Hello wrld here.";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

/** Types into the textarea, checks, and opens the full card from the pill. */
async function checkedTextarea(page: Page, text = TEXT) {
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially(text);
  await pill(page).click();
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");
  await pill(page).click();
  await expect(panel(page)).toBeVisible();
  return t;
}

const tab = (page: Page, name: string) => panel(page).getByRole("tab", { name });

test.describe("Rewrite", () => {
  test("three versions, pick one, use it, then one Undo puts the text back", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await tab(page, "Rewrite").click();
    await panel(page).getByRole("button", { name: "Formal" }).click();
    const versions = panel(page).locator(".version");
    await expect(versions).toHaveCount(3);
    expect((await calls("/v1/tone/adjust")).map((c) => c.body)).toEqual([{ text: TEXT, tone: "formal", language: "auto", variations: 3, fresh: false }]);
    await versions.nth(1).click();
    await panel(page).getByRole("button", { name: "Use this" }).click();
    await expect(t).toHaveValue(`Formal two: ${TEXT}`);
    await expect(panel(page)).toContainText("Done. Undo is on the Review tab.");

    await tab(page, "Review").click();
    await panel(page).getByRole("button", { name: "Undo" }).click();
    await expect(t).toHaveValue(TEXT);
  });

  test("with text selected, only the selection is rewritten", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page, "Keep this. Change wrld here.");
    await t.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(11, 28));
    await tab(page, "Rewrite").click();
    await panel(page).getByRole("button", { name: "Formal" }).click();
    await expect(panel(page)).toContainText("Only the text you selected is used.");
    expect((await calls("/v1/tone/adjust"))[0]!.body).toMatchObject({ text: "Change wrld here." });
    await panel(page).getByRole("button", { name: "Use this" }).click();
    await expect(t).toHaveValue("Keep this. Formal one: Change wrld here.");
  });

  test("3 more asks for fresh versions", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    await tab(page, "Rewrite").click();
    await panel(page).getByRole("button", { name: "Simple" }).click();
    await expect(panel(page).locator(".version")).toHaveCount(3);
    await panel(page).getByRole("button", { name: "3 more" }).click();
    await expect(panel(page).locator(".version").first()).toHaveText(`Fresh one: ${TEXT}`);
    expect((await calls("/v1/tone/adjust")).map((c) => c.body?.fresh)).toEqual([false, true]);
  });

  test("if the text changed after the versions were made, nothing is replaced", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await tab(page, "Rewrite").click();
    await panel(page).getByRole("button", { name: "Formal" }).click();
    await expect(panel(page).locator(".version")).toHaveCount(3);
    await t.press("End");
    await page.keyboard.type(" More");
    await panel(page).getByRole("button", { name: "Use this" }).click();
    await expect(panel(page)).toContainText("Your text changed since this was made.");
    await expect(t).toHaveValue(`${TEXT} More`);
  });

  test("more than 3,000 characters is refused before anything is sent", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await t.evaluate((el: HTMLTextAreaElement) => {
      el.value = `${el.value} ${"word ".repeat(700)}`;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tab(page, "Rewrite").click();
    await panel(page).getByRole("button", { name: "Formal" }).click();
    await expect(panel(page)).toContainText("This works on up to 3,000 characters.");
    expect(await calls("/v1/tone/adjust")).toHaveLength(0);
  });
});

test.describe("Humanize (as Desktop's card)", () => {
  test("Premium: a voice makes a version, Use this puts it in, one Undo puts the text back", async ({ context, worker }) => {
    await fetch(`${PAGES}/__reset?plan=premium`);
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await expect(panel(page).getByRole("tab")).toHaveText(["Review", "Rewrite", "Humanize", "Translate"]);
    // "Beta" (overlay/Beta.tsx): the grammar check (Review) has no label; an AI tool is named
    // "…, beta" and shows the pill before its intro.
    await expect(panel(page).locator(".beta")).toHaveCount(0);
    await expect(tab(page, "Review")).toHaveAccessibleName("Review");
    await expect(tab(page, "Humanize")).toHaveAccessibleName("Humanize, beta");
    await tab(page, "Humanize").click();
    await expect(panel(page).locator(".beta")).toHaveText(["Beta"]);
    await expect(panel(page).locator(".beta")).toBeVisible();
    await expect(panel(page)).toContainText("Make AI-sounding text read like a person wrote it.");
    await panel(page).getByRole("button", { name: "Scholar" }).click();
    await expect(panel(page).locator(".version")).toHaveText(`Human (scholar): ${TEXT}`);
    expect((await calls("/v1/humanize")).map((c) => c.body)).toEqual([{ text: TEXT, voice: "scholar", language: "auto" }]);
    await panel(page).getByRole("button", { name: "Use this" }).click();
    await expect(t).toHaveValue(`Human (scholar): ${TEXT}`);
    await tab(page, "Review").click();
    await panel(page).getByRole("button", { name: "Undo" }).click();
    await expect(t).toHaveValue(TEXT);
  });

  test("Free: the server's refusal says it is Premium and offers See plans", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    await tab(page, "Humanize").click();
    await panel(page).getByRole("button", { name: "Natural" }).click();
    await expect(panel(page)).toContainText("Humanize is part of Premium.");
    await expect(panel(page).getByRole("button", { name: "See plans" })).toBeVisible();
  });
});

test.describe("Translate", () => {
  test("English text defaults to Tibetan; the translation can be used", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await tab(page, "Translate").click();
    await expect(panel(page).getByRole("button", { name: "Tibetan" })).toHaveAttribute("aria-pressed", "true");
    await panel(page).getByRole("button", { name: "Translate", exact: true }).click();
    await expect(panel(page).locator(".version")).toHaveText("བཀྲ་ཤིས་བདེ་ལེགས།");
    // The Tibetan result uses the bundled font, though the UI and the text are English (not the tiny fallback).
    await expect.poll(() => panel(page).locator(".version").first().evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?f[0-9a-f]{16}"?,/);
    expect((await calls("/v1/translation/translate"))[0]!.body).toEqual({ text: TEXT, sourceLang: "auto", targetLang: "tibetan" });
    await panel(page).getByRole("button", { name: "Use this" }).click();
    await expect(t).toHaveValue("བཀྲ་ཤིས་བདེ་ལེགས།");
  });

  test("another language chip translates at once", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    await tab(page, "Translate").click();
    await panel(page).getByRole("button", { name: "Hindi" }).click();
    await expect(panel(page).locator(".version")).toHaveText(`[hindi] ${TEXT}`);
  });

  test("search all languages: typing stays in the field, picking translates and shows the chip", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await tab(page, "Translate").click();
    const search = panel(page).getByPlaceholder("Search 95 languages…");
    await search.click();
    await search.pressSequentially("deut");
    await expect(t).toHaveValue(TEXT); // nothing leaked into the page's editor
    const rows = panel(page).locator(".lang-row");
    await expect(rows).toHaveCount(1);
    await rows.first().click();
    await expect(panel(page).locator(".version")).toHaveText(`[german] ${TEXT}`);
    await expect(panel(page).locator(".lang-list")).toHaveCount(0);
    await expect(panel(page).getByRole("button", { name: "German", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect((await calls("/v1/translation/translate"))[0]!.body).toMatchObject({ targetLang: "german" });
  });
});

test.describe("feedback", () => {
  test("thumbs up sends one rating that points at the check", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    const checkId = (await calls("/v1/grammar/check-v2"))[0]!.requestId;
    expect(checkId).toMatch(/^[0-9a-f-]{36}$/);
    await panel(page).getByRole("button", { name: "Good result" }).click();
    await expect(panel(page)).toContainText("Thanks!");
    await expect.poll(async () => (await calls("/v1/feedback")).length).toBe(1);
    const body = (await calls("/v1/feedback"))[0]!.body!;
    expect(body).toMatchObject({ feature: "grammar", rating: "up", requestId: checkId, platform: "web", screen: "browser_extension" });
    // A bare rating carries no text (security review M1).
    expect(body.inputText).toBeUndefined();
    expect(body.outputText).toBeUndefined();
    expect(String(body.appVersion)).toMatch(/^extension-/);
    // Once rated, the pair does nothing more.
    await page.waitForTimeout(2100);
    await panel(page).getByRole("button", { name: "Bad result" }).click();
    await expect(panel(page).locator(".sheet")).toHaveCount(0);
    expect(await calls("/v1/feedback")).toHaveLength(1);
  });

  test("thumbs down opens the form; Cancel still sends the bare rating", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    await panel(page).getByRole("button", { name: "Bad result" }).click();
    await expect(panel(page).getByText("What went wrong?")).toBeVisible();
    await panel(page).getByRole("button", { name: "Cancel" }).click();
    await expect.poll(async () => (await calls("/v1/feedback")).length).toBe(1);
    expect((await calls("/v1/feedback"))[0]!.body).toMatchObject({ rating: "down" });
    expect((await calls("/v1/feedback"))[0]!.body!.comment).toBeUndefined();
    expect((await calls("/v1/feedback"))[0]!.body!.inputText).toBeUndefined();
  });

  // The card grows after it is placed (the form is taller than the suggestions): it must move up, or
  // its buttons end up below the window where nobody can reach them.
  test("the card stays inside the window when the form makes it taller", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    // A window with just enough room under the pill for the card as it was placed.
    await page.setViewportSize({ width: 1280, height: 640 });
    await panel(page).getByRole("button", { name: "Bad result" }).click();
    await expect(panel(page).locator(".sheet")).toBeVisible();
    await expect.poll(() => panel(page).evaluate((el) => el.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(0);
    expect(await panel(page).evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
  });

  test("a page script's Escape does not close the form or send anything", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    await panel(page).getByRole("button", { name: "Bad result" }).click();
    await expect(panel(page).locator(".sheet")).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await page.waitForTimeout(300);
    await expect(panel(page).locator(".sheet")).toBeVisible();
    expect(await calls("/v1/feedback")).toHaveLength(0);
    // The user's own Escape closes it (and sends the bare rating).
    await page.keyboard.press("Escape");
    await expect(panel(page).locator(".sheet")).toHaveCount(0);
    await expect.poll(async () => (await calls("/v1/feedback")).length).toBe(1);
  });

  test("Wrong suggestion: typing stays in the form, the page does not see the keys, Send reports it", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    const t = await checkedTextarea(page);
    await page.evaluate(() => {
      (window as unknown as { keys: number }).keys = 0;
      document.addEventListener("keydown", () => (window as unknown as { keys: number }).keys++);
    });
    await panel(page).getByRole("button", { name: "Wrong suggestion?" }).click();
    await panel(page).locator(".sheet textarea").first().click();
    await page.keyboard.type("Not a typo");
    expect(await page.evaluate(() => (window as unknown as { keys: number }).keys)).toBe(0);
    await expect(t).toHaveValue(TEXT);
    await panel(page).getByRole("button", { name: "Send" }).click();
    await expect(panel(page)).toContainText("Thanks — we got your feedback.");
    const body = (await calls("/v1/feedback"))[0]!.body!;
    expect(body).toMatchObject({ rating: "down", issues: ["wrong_correction"], comment: "Not a typo", suggestion: { original: "wrld", replacement: "world", type: "spelling" } });
  });

  test("the check report needs a comment and sends every suggestion with what happened to it", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await checkedTextarea(page);
    await panel(page).getByRole("button", { name: "Dismiss" }).click();
    await panel(page).getByRole("button", { name: "Report a problem with this check" }).click();
    const send = panel(page).getByRole("button", { name: "Send" });
    await expect(send).toBeDisabled();
    await panel(page).locator(".sheet textarea").first().fill("It missed something");
    await send.click();
    await expect(panel(page)).toContainText("Thanks — we got your feedback.");
    const body = (await calls("/v1/feedback"))[0]!.body!;
    expect(body.rating).toBeUndefined();
    expect(body).toMatchObject({ comment: "It missed something", expectedText: TEXT, suggestions: [{ original: "wrld", replacement: "world", status: "dismissed" }] });
  });
});

test("feedback on a long text sends only the part that was checked (EXT-14)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  const start = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} `.padEnd(199, "x")).join("\n");
  await t.fill(`${start}\nHello wrld here.`);
  await t.press("End");
  await t.press("Control+End");
  await pill(page).click();
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");
  const checked = ((await calls("/v1/grammar/check-v2"))[0]!.body as { text: string }).text;
  expect(checked.length).toBeLessThan(5_200);
  await pill(page).click();
  await panel(page).getByRole("button", { name: "Report a problem with this check" }).click();
  await panel(page).locator(".sheet textarea").first().fill("Missed one");
  await panel(page).getByRole("button", { name: "Send" }).click();
  await expect(panel(page)).toContainText("Thanks — we got your feedback.");
  const body = (await calls("/v1/feedback"))[0]!.body!;
  expect(body.inputText).toBe(checked);
  expect(body.expectedText).toBe(checked.trim());
  expect(String(body.inputText)).not.toContain("Paragraph 0 ");
});

test.describe("Rewrite in rich editors", () => {
  for (const name of ["lexical", "prosemirror", "quill"]) {
    test(`${name}: Use this reaches the editor's own model`, async ({ context, worker }) => {
      await signIn(worker);
      const page = await context.newPage();
      await page.goto(`${PAGES}/${name}.html`);
      await page.locator('#ed[contenteditable="true"], #ed [contenteditable="true"]').first().click();
      await page.keyboard.type(TEXT);
      await pill(page).click();
      await expect(pill(page).locator(".pill-badge")).toHaveText("1");
      await pill(page).click();
      await tab(page, "Rewrite").click();
      await panel(page).getByRole("button", { name: "Formal" }).click();
      await panel(page).getByRole("button", { name: "Use this" }).click();
      await expect(page.locator("#model")).toHaveText(`Formal one: ${TEXT}`);
    });
  }
});
