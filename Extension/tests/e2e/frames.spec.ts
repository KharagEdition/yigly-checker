// Editors the content script used to miss (audit EXT-6, EXT-7) and how underlines follow the page
// (EXT-11, EXT-19).
import { PAGES, expect, test } from "./fixtures";
import { firstMarkTop, marks, overlay, panel, pill, signIn } from "./helpers";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

for (const id of ["blank", "srcdoc"]) {
  test(`a designMode/contenteditable editor in an ${id} iframe gets the pill and a check (EXT-6)`, async ({ context, worker }) => {
    await signIn(worker);
    const page = await context.newPage();
    await page.goto(`${PAGES}/frames.html`);
    const frame = page.frameLocator(`#${id}`);
    await frame.locator("body").click();
    await page.keyboard.type("Hello wrld, nice day.");
    const framePill = frame.locator("yigly-overlay .pill");
    await expect(framePill).toBeVisible();
    await framePill.click();
    await expect(frame.locator("yigly-overlay .mark")).toHaveCount(1);
  });
}

test("a textarea inside a web component's shadow root is checked and fixed (EXT-7)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/frames.html`);
  const t = page.locator("#comp").locator("#st");
  await t.click();
  await t.pressSequentially("Hello wrld, nice day.");
  await expect(pill(page)).toBeVisible();
  await pill(page).click();
  await expect(marks(page)).toHaveCount(1);
  await pill(page).click();
  await panel(page).getByRole("button", { name: "Accept" }).click();
  await expect(t).toHaveValue("Hello world, nice day.");
});

test("a contenteditable inside a shadow root is checked and fixed (EXT-7)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/frames.html`);
  const ce = page.locator("#comp").locator("#sce");
  await ce.click();
  await page.keyboard.type("Hello wrld, nice day.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(1);
  await pill(page).click();
  await panel(page).getByRole("button", { name: "Accept" }).click();
  await expect(ce).toHaveText("Hello world, nice day.");
});

test("underlines follow the text when the page changes the editor's DOM (EXT-11)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/contenteditable.html`);
  const ce = page.locator("#ce");
  await ce.click();
  await page.keyboard.type("Hello wrld, nice day.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(1);
  // Found and measured in one page script (firstMarkTop): the underline's element is replaced as it moves.
  let before = 0;
  await expect.poll(async () => (before = (await firstMarkTop(page)) ?? Number.NaN)).not.toBeNaN();
  // A page script adds an empty block above the text (an image loading, a toolbar): no input event.
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.style.height = "60px";
    document.getElementById("ce")!.prepend(spacer);
  });
  await expect.poll(async () => (await firstMarkTop(page)) ?? -1).toBeGreaterThan(before + 40);
});

test("the textarea's measuring copy is not in the page's DOM (EXT-19)", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld, teh cat.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(2);
  expect(await page.evaluate(() => document.querySelectorAll("[data-yigly-mirror]").length)).toBe(0);
  // It lives in the overlay's own shadow root (open only in e2e builds).
  await expect(overlay(page).locator("[data-yigly-mirror]")).toHaveCount(1);
});
