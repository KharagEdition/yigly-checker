// Quoted mail in Gmail and Outlook replies is never sent for checking (audit EXT-3).
import { PAGES, expect, test } from "./fixtures";
import { calls, marks, pill, signIn } from "./helpers";

const CHECK = "/v1/grammar/check-v2";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

for (const [name, id] of [
  ["Gmail", "gmail"],
  ["Outlook", "outlook"],
] as const) {
  test(`${name} reply: only the user's own text is checked`, async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/mail.html`);
    await page.locator(`#${id}-mine`).click();
    await page.keyboard.type("Hello wrld, thanks.");
    await pill(page).click();
    await expect(marks(page)).toHaveCount(1);
    const sent = (await calls(CHECK)).map((c) => (c.body as { text: string }).text);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Hello wrld, thanks.");
    expect(sent[0]).not.toMatch(/Teh|recieve|Ann|From:/);
  });
}
