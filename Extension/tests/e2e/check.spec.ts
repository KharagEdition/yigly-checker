import type { Page, Worker } from "@playwright/test";
import { PAGES, expect, test } from "./fixtures";

interface Logged {
  path: string;
  body: { text?: string } | null;
}
const log = async () => (await (await fetch(`${PAGES}/__log`)).json()) as Logged[];
const checks = async () => (await log()).filter((c) => c.path === "/v1/grammar/check-v2");

async function signIn(worker: Worker) {
  await worker.evaluate(async () => {
    const c = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    await c.storage.session.set({ "auth.accessToken": "access-1" });
    // The refresh token and account live in the extension's IndexedDB (src/bg/vault.ts).
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("yigly", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("vault");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction("vault", "readwrite");
        tx.objectStore("vault").put("refresh-1", "auth.refreshToken");
        tx.objectStore("vault").put({ uid: "u1", email: "tester@example.com", name: "Tester" }, "auth.user");
        tx.oncomplete = () => {
          req.result.close();
          resolve();
        };
      };
    });
  });
}

const overlay = (page: Page) => page.locator("yigly-overlay");
const pill = (page: Page) => overlay(page).locator(".pill");
const marks = (page: Page) => overlay(page).locator(".mark");
const panel = (page: Page) => overlay(page).locator(".panel");

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

test.describe("textarea", () => {
  test("check, underline, hover card, accept, accept all, undo", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    const t = page.locator("#t");
    await t.click();
    await t.pressSequentially("Hello wrld, teh cat will recieve it.");
    await expect(pill(page)).toBeVisible();
    // Nothing is sent before the click (auto-check is off by default).
    expect(await checks()).toHaveLength(0);

    await pill(page).click();
    await expect(pill(page).locator(".pill-badge")).toHaveText("3");
    await expect(marks(page)).toHaveCount(3);
    expect((await checks()).map((c) => c.body)).toEqual([{ text: "Hello wrld, teh cat will recieve it.", language: "auto", allowRulesFallback: true }]);

    // Underlines sit inside the field, under the text line.
    const field = (await t.boundingBox())!;
    for (const box of await Promise.all((await marks(page).all()).map((m) => m.boundingBox()))) {
      expect(box!.x).toBeGreaterThanOrEqual(field.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(field.x + field.width);
      expect(box!.y).toBeGreaterThan(field.y);
      expect(box!.y).toBeLessThan(field.y + 40);
    }

    // Hovering an underline opens that word's card.
    const first = (await marks(page).first().boundingBox())!;
    await page.mouse.move(first.x + first.width / 2, first.y - 6);
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator(".card")).toHaveCount(1);
    await expect(panel(page).locator("ins")).toContainText("world");
    await panel(page).getByRole("button", { name: "Accept" }).click();
    await expect(t).toHaveValue("Hello world, teh cat will recieve it.");
    await expect(marks(page)).toHaveCount(2);

    // Accept all from the pill card, then one Undo puts the text back.
    await page.mouse.move(5, 5);
    await pill(page).click();
    await panel(page).getByRole("button", { name: "Accept all 2" }).click();
    await expect(t).toHaveValue("Hello world, the cat will receive it.");
    await expect(marks(page)).toHaveCount(0);
    await panel(page).getByRole("button", { name: "Undo" }).click();
    await expect(t).toHaveValue("Hello world, teh cat will recieve it.");
    // Redo (as on Desktop) puts the fixes back.
    await panel(page).getByRole("button", { name: "Redo" }).click();
    await expect(t).toHaveValue("Hello world, the cat will receive it.");
    await expect(panel(page).getByRole("button", { name: "Redo" })).toHaveCount(0);
  });

  test("a passing AI hiccup is asked once more and never reaches the user (Desktop RETRY_AFTER)", async ({ context, worker }) => {
    await fetch(`${PAGES}/__reset?hiccups=1`);
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    const t = page.locator("#t");
    await t.click();
    await t.pressSequentially("Hello wrld, teh cat.");
    await pill(page).click();
    await expect(pill(page).locator(".pill-badge")).toHaveText("2");
    // The first answer failed, the second (same text) was shown: no error ever reached the pill.
    expect((await checks()).map((c) => c.body?.text)).toEqual(["Hello wrld, teh cat.", "Hello wrld, teh cat."]);
  });

  test("typing keeps fixes on untouched words and a stale answer is thrown away", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    const t = page.locator("#t");
    await t.click();
    await t.fill("Hello wrld, teh cat.");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(2);
    await t.press("End");
    await t.pressSequentially(" More words here");
    await expect(marks(page)).toHaveCount(2);
    await expect(pill(page).locator(".pill-badge")).toHaveText("2");

    // A slow answer for text that changed meanwhile is ignored. (New text without the old words, so
    // no earlier fix carries over.)
    await fetch(`${PAGES}/__reset?delayMs=800`);
    await t.fill("Brand new text to recieve.");
    await pill(page).click();
    await t.pressSequentially(" typed while checking");
    await page.waitForTimeout(1200);
    expect(await checks()).toHaveLength(1);
    // No full-check underline: the stale answer was dropped. The instant check (on by default) still
    // marks, dashed, "recieve" (a misspelling) and "typed" (a sentence starting lowercase).
    await expect(overlay(page).locator(".mark:not(.mark-basic)")).toHaveCount(0);
    await expect(overlay(page).locator(".mark.mark-basic")).toHaveCount(2);
  });

  test("a React-style controlled field keeps the accepted fix", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/controlled.html`);
    const t = page.locator("#t");
    await t.click();
    await t.pressSequentially("Hello wrld again.");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(1);
    await pill(page).click();
    await panel(page).getByRole("button", { name: "Accept" }).click();
    await page.waitForTimeout(150);
    await expect(t).toHaveValue("Hello world again.");
    await expect(page.locator("#model")).toHaveText("Hello world again.");
  });

  test("never reads a password field or a card field, and never sends without a check", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#pw").click();
    await page.locator("#pw").pressSequentially("hunter2 secret words");
    await page.locator("#cc").click();
    await page.locator("#cc").pressSequentially("4111 1111 1111 1111 and more");
    await page.waitForTimeout(5500); // past the 5 s auto-check pause
    await expect(pill(page)).toHaveCount(0);
    expect(await checks()).toHaveLength(0);
  });

  test("a click made by a page script does not start a check", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.locator("#t").fill("Hello wrld, teh cat.");
    await expect(pill(page)).toBeVisible();
    await page.evaluate(() => {
      const root = document.querySelector("yigly-overlay")!.shadowRoot!;
      (root.querySelector(".pill") as HTMLButtonElement).click();
    });
    await page.waitForTimeout(500);
    expect(await checks()).toHaveLength(0);
  });

  test("no fix is applied while an input method is composing", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    const t = page.locator("#t");
    await t.click();
    await t.fill("Hello wrld here.");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(1);
    await page.evaluate(() => document.getElementById("t")!.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
    await pill(page).click();
    await panel(page).getByRole("button", { name: "Accept" }).click();
    await expect(t).toHaveValue("Hello wrld here.");
    // EXT-21: say why (the text did not change; the input method is still composing).
    await expect(panel(page)).toContainText("Finish typing first, then try again.");
    await page.evaluate(() => document.getElementById("t")!.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
    await panel(page).getByRole("button", { name: "Accept" }).click();
    await expect(t).toHaveValue("Hello world here.");
  });
});

test.describe("auto-check", () => {
  async function autoOn(worker: Worker) {
    await worker.evaluate(() => (globalThis as unknown as { chrome: typeof chrome }).chrome.storage.local.set({ settings: { autoCheck: true } }));
  }

  test("with auto-check on, the user's typing is checked 5 s after it stops", async ({ context, worker }) => {
    await signIn(worker);
    await autoOn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.keyboard.type("Hello wrld here.");
    await page.waitForTimeout(1500);
    expect(await checks()).toHaveLength(0);
    await expect.poll(async () => (await checks()).length, { timeout: 8000 }).toBe(1);
  });

  test("with the basic check off, the auto-check waits the old 3 s (nothing covers a 5 s wait)", async ({ context, worker }) => {
    await signIn(worker);
    await worker.evaluate(() =>
      (globalThis as unknown as { chrome: typeof chrome }).chrome.storage.local.set({ settings: { autoCheck: true, basicCheck: false } }),
    );
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.keyboard.type("Hello wrld here.");
    const typed = Date.now();
    await page.waitForTimeout(1500);
    expect(await checks()).toHaveLength(0);
    await expect.poll(async () => (await checks()).length, { timeout: 8000, intervals: [100] }).toBe(1);
    // 3 s after the last key, well before the 5 s of the basic-check setting.
    expect(Date.now() - typed).toBeLessThan(4600);
  });

  test("a page script changing the field does not start an auto-check", async ({ context, worker }) => {
    await signIn(worker);
    await autoOn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const t = document.getElementById("t") as HTMLTextAreaElement;
      t.value = "Text a page script wrote, with wrld.";
      t.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.waitForTimeout(6000); // past the 5 s auto-check pause
    expect(await checks()).toHaveLength(0);
  });
});

test.describe("contenteditable", () => {
  test("bare contenteditable: check, accept, accept all", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/contenteditable.html`);
    const ce = page.locator("#ce");
    await ce.click();
    await page.keyboard.type("Hello wrld.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Then teh end.");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(2);
    await pill(page).click();
    await panel(page).getByRole("button", { name: "Accept all 2" }).click();
    await expect(ce).toHaveText(/Hello world\.\s*Then the end\./);
    await expect(marks(page)).toHaveCount(0);
  });

  test("a site opt-out field gets no pill", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/contenteditable.html`);
    await page.locator("#optout").click();
    await page.keyboard.type(" with wrld");
    await page.waitForTimeout(300);
    await expect(pill(page)).toHaveCount(0);
  });

  test("a model-backed editor (beforeinput) takes the fix through its own model", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/model-editor.html`);
    await page.locator("#ed").click();
    await page.keyboard.type("Hello wrld from the model.");
    await expect(page.locator("#model")).toHaveText("Hello wrld from the model.");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(1);
    await pill(page).click();
    await panel(page).getByRole("button", { name: "Accept" }).click();
    await expect(page.locator("#model")).toHaveText("Hello world from the model.");
    await expect(marks(page)).toHaveCount(0);
  });
});

test.describe("Tibetan", () => {
  // ཀ + U+0F73 is not NFC: the server sees ཀ + U+0F71 U+0F72 (one unit longer), so its offsets must
  // be mapped back to the field's text.
  const TEXT = "ཀཱི་ཡིག་གེ་བཀྲ་ཤིས་བདེ་ལེགས་";

  test("textarea: non-NFC text, underlines inside the wrapped field, accept", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/tibetan.html`);
    const t = page.locator("#t");
    await t.click();
    await t.fill(TEXT);
    await pill(page).click();
    await expect(marks(page)).not.toHaveCount(0);
    const sent = (await checks())[0]!.body!.text!;
    expect(sent).toBe(TEXT);
    const field = (await t.boundingBox())!;
    for (const box of await Promise.all((await marks(page).all()).map((m) => m.boundingBox()))) {
      expect(box!.x).toBeGreaterThanOrEqual(field.x - 1);
      expect(box!.y).toBeGreaterThan(field.y);
      expect(box!.y).toBeLessThan(field.y + field.height);
    }
    await pill(page).click();
    await panel(page).getByRole("button", { name: /Accept all/ }).click();
    await expect(t).toHaveValue("ཀཱི་ཡི་གེ་བཀྲ་ཤིས་བདེ་ལེགས།");
  });

  test("contenteditable: accept a Tibetan fix", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/tibetan.html`);
    await page.locator("#ce").click();
    await page.keyboard.insertText("ཡིག་གེ་འདི་ཡག་པོ་འདུག");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(1);
    await pill(page).click();
    await panel(page).getByRole("button", { name: "Accept" }).click();
    await expect(page.locator("#ce")).toHaveText("ཡི་གེ་འདི་ཡག་པོ་འདུག");
  });
});

test.describe("account and plan states", () => {
  test("signed out: the pill offers sign-in and nothing is sent", async ({ context }) => {
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.locator("#t").fill("Hello wrld, teh cat.");
    await pill(page).click();
    await expect(panel(page)).toContainText("Sign in to Yigly to check your writing.");
    expect(await checks()).toHaveLength(0);
  });

  test("plan limit: the server's message and a plans link, no retry", async ({ context, worker }) => {
    await signIn(worker);
    await fetch(`${PAGES}/__reset?planLimit=1`);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.locator("#t").fill("Hello wrld, teh cat.");
    await pill(page).click();
    await expect(panel(page)).toContainText("You have used today's 5,000 words.");
    await expect(panel(page).getByRole("button", { name: "See plans" })).toBeVisible();
    expect(await checks()).toHaveLength(1);
  });

  test("short text asks for more before checking", async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/textarea.html`);
    await page.locator("#t").click();
    await page.locator("#t").fill("Hi");
    await expect(pill(page)).toHaveCount(0);
  });
});

test.describe("real editors", () => {
  for (const name of ["lexical", "prosemirror", "quill"]) {
    test(`${name}: check, accept, and fixes that follow typing reach the editor's own model`, async ({ context, worker }) => {
      await signIn(worker);
      const page = await context.newPage();
      await page.goto(`${PAGES}/${name}.html`);
      await page.locator('#ed[contenteditable="true"], #ed [contenteditable="true"]').first().click();
      await page.keyboard.type("Hello wrld, teh end.");
      await expect(page.locator("#model")).toHaveText("Hello wrld, teh end.");
      await pill(page).click();
      await expect(marks(page)).toHaveCount(2);
      await pill(page).click();
      await panel(page).getByRole("button", { name: "Accept" }).first().click();
      await expect(page.locator("#model")).toHaveText("Hello world, teh end.");
      await expect(marks(page)).toHaveCount(1);
      await page.keyboard.press("End");
      await page.keyboard.type(" More.");
      await expect(page.locator("#model")).toHaveText("Hello world, teh end. More.");
      await expect(marks(page)).toHaveCount(1);
      // The card opened from the pill stays open while typing.
      await expect(panel(page)).toBeVisible();
      await panel(page).getByRole("button", { name: "Accept" }).first().click();
      await expect(page.locator("#model")).toHaveText("Hello world, the end. More.");
      await expect(marks(page)).toHaveCount(0);
    });
  }
});
