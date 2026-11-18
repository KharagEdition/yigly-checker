// The basic check: Harper's WebAssembly in the real service worker, underlines without a server.
import { PAGES, expect, test } from "./fixtures";
import { calls, log, marks, panel, pill, setSettings, signIn } from "./helpers";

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

test("leaves Tibetan text alone, and stays off when turned off", async ({ context, worker }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.fill("བཀྲ་ཤིས་བདེ་ལེགས། I has a apple.");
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
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld, it is more better.");
  await expect(marks(page)).toHaveCount(1, { timeout: 10_000 }); // "more better": "wrld" is spelling, left out
  expect(await calls("/v1/grammar/check-v2")).toHaveLength(0);
  await pill(page).click();
  // The mock server knows only "wrld": its answer is what the card now shows.
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");
  await expect(panel(page)).toContainText("world");
  await expect(panel(page).locator(".basic")).toHaveCount(0);
  expect(await calls("/v1/grammar/check-v2")).toHaveLength(1);
});
