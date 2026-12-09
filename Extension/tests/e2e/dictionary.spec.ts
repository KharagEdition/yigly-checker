// The personal dictionary end to end (docs/engineering/PERSONAL-DICTIONARY-PLAN.md): "Add to
// dictionary" on a card, Undo, the words sent with a check, the offer after repeated Dismiss, and the
// options page list. The account is the mock backend in serve.mjs.
import type { Page, Worker } from "@playwright/test";
import { PAGES, expect, test } from "./fixtures";
import { calls, panel, pill, signIn } from "./helpers";

const CHECK = "/v1/grammar/check-v2";
const DICT = "/v1/user/dictionary";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset?dict=Samye,momo`);
});

/** Types `text` in the textarea page and runs the full check from the pill. */
async function checkText(page: Page, text: string) {
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially(text);
  // The first click runs the check, the next opens the card (the basic check may already have opened it).
  await pill(page).click();
  await expect(pill(page).locator(".pill-badge")).toBeVisible();
  await expect.poll(async () => (await calls(CHECK)).length).toBeGreaterThan(0);
  if (!(await panel(page).isVisible())) await pill(page).click();
  await expect(panel(page)).toBeVisible();
}

const card = (page: Page, word: string) => panel(page).locator(".card").filter({ hasText: word });

async function storedWords(worker: Worker): Promise<string[]> {
  return worker.evaluate(async () => {
    const c = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    return ((await c.storage.local.get("dictionary")).dictionary as { words?: string[] } | undefined)?.words ?? [];
  });
}

test("sends only the dictionary words in the text; Add to dictionary drops the card, syncs, and Undo brings it back", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await checkText(page, "We saw Samye, teh old monastery, in the wrld.");
  // The account's list was read before the check; only "Samye" is in this text ("momo" is not).
  const sent = await calls(CHECK);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.body).toMatchObject({ dictionary: ["Samye"] });
  await expect(card(page, "teh")).toHaveCount(1);

  await card(page, "teh").getByRole("button", { name: "Add to dictionary" }).click();
  await expect(card(page, "teh")).toHaveCount(0);
  await expect(panel(page).locator(".note.added")).toContainText("Added “teh”");
  await expect.poll(async () => (await calls(DICT)).filter((c) => c.method === "POST").map((c) => c.body)).toContainEqual({ add: ["teh"], since: 1 });
  await expect.poll(() => storedWords(worker)).toContain("teh");

  await panel(page).locator(".note.added").getByRole("button", { name: "Undo" }).click();
  await expect(card(page, "teh")).toHaveCount(1);
  await expect.poll(async () => (await calls(DICT)).filter((c) => c.method === "POST").map((c) => c.body)).toContainEqual({ remove: ["teh"], since: 2 });
  await expect.poll(() => storedWords(worker)).not.toContain("teh");
});

test("a word added before a check is never shown, and is sent with it", async ({ context, worker }) => {
  await fetch(`${PAGES}/__reset?dict=teh`);
  await signIn(worker);
  const page = await context.newPage();
  await checkText(page, "Hello wrld, teh cat is here.");
  expect((await calls(CHECK))[0]!.body).toMatchObject({ dictionary: ["teh"] });
  await expect(card(page, "wrld")).toHaveCount(1);
  // The mock server does not filter: the extension does.
  await expect(card(page, "teh")).toHaveCount(0);
});

test("offers to add a word after it was dismissed in 3 different texts", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  for (let i = 0; i < 3; i++) {
    await checkText(page, `Text ${i}: teh cat sat down.`);
    await card(page, "teh").getByRole("button", { name: "Dismiss" }).click();
    await expect(card(page, "teh")).toHaveCount(0);
  }
  await checkText(page, "Text 3: teh cat sat down.");
  await expect(card(page, "teh")).toContainText("You often keep “teh”. Add it to your dictionary?");
  await card(page, "teh").getByRole("button", { name: "Add", exact: true }).click();
  await expect(card(page, "teh")).toHaveCount(0);
  await expect.poll(async () => (await calls(DICT)).filter((c) => c.method === "POST").map((c) => c.body)).toContainEqual({ add: ["teh"], since: 1 });
  // The counts never left the device.
  for (const c of await calls(DICT)) expect(JSON.stringify(c.body ?? {})).not.toContain("count");
});

test("options page: list, add, refuse with a reason, remove", async ({ context, worker, extensionId }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  const section = page.locator("section.dictionary");
  // The account's words arrive (the page asks the worker to sync).
  await expect(section.locator(".words li")).toHaveCount(2);
  // The free plan's limit, from the account's answer.
  await expect(section.locator("h2")).toContainText("2 / 100");

  const input = section.getByLabel("Add a word");
  await input.fill("two words");
  await section.getByRole("button", { name: "Add", exact: true }).click();
  await expect(section.getByRole("alert")).toContainText("without spaces");

  await input.fill("Lhasa");
  await section.getByRole("button", { name: "Add", exact: true }).click();
  await expect(section.locator(".words li")).toHaveCount(3);
  await expect.poll(async () => (await calls(DICT)).filter((c) => c.method === "POST").map((c) => c.body)).toContainEqual({ add: ["Lhasa"], since: 1 });

  await section.getByRole("button", { name: "Remove momo from your dictionary" }).click();
  await expect(section.locator(".words li")).toHaveCount(2);
  await expect.poll(async () => (await calls(DICT)).filter((c) => c.method === "POST").map((c) => c.body)).toContainEqual({ remove: ["momo"], since: 2 });
});
