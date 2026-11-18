// Possible issues (Tibetan rule flags) are shown with their options and "Keep as is", like the web
// editor, and are never applied by Accept all (audit EXT-5). The mock server flags "ཡིན་པས".
import { PAGES, expect, test } from "./fixtures";
import { marks, panel, pill, signIn } from "./helpers";

const TEXT = "ཡིག་གེ་ཡིན་པས་བཀྲ་ཤིས་བདེ་ལེགས་";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

test("a possible issue offers its options, stays out of Accept all, and an option can be picked", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  // Three Tibetan cards make a tall card: room for its footer.
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(`${PAGES}/tibetan.html`);
  const t = page.locator("#t");
  await t.click();
  await t.fill(TEXT);
  await pill(page).click();
  await expect(pill(page).locator(".pill-badge")).toHaveText("3");
  await expect(marks(page)).not.toHaveCount(0);

  await pill(page).click();
  const flag = panel(page).locator(".card-possible");
  await expect(flag).toHaveCount(1);
  await expect(flag).toContainText("Possible issue");
  await expect(flag).toContainText("Check the case ending here.");
  await expect(flag.getByRole("button", { name: "ཡིན་པའི" })).toBeVisible();
  await expect(flag.getByRole("button", { name: "Keep as is" })).toBeVisible();

  // Accept all counts and applies only the two sure fixes.
  await panel(page).getByRole("button", { name: "Accept all 2" }).click();
  await expect(t).toHaveValue("ཡི་གེ་ཡིན་པས་བཀྲ་ཤིས་བདེ་ལེགས།");
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");

  await panel(page).locator(".card-possible").getByRole("button", { name: "ཡིན་ནས" }).click();
  await expect(t).toHaveValue("ཡི་གེ་ཡིན་ནས་བཀྲ་ཤིས་བདེ་ལེགས།");
});

test("Keep as is leaves the text unchanged and removes the flag", async ({ context, worker }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/tibetan.html`);
  const t = page.locator("#t");
  await t.click();
  await t.fill("ང་ཡིན་པས་ཡག་པོ་འདུག");
  await pill(page).click();
  await expect(pill(page).locator(".pill-badge")).toHaveText("1");
  await pill(page).click();
  await panel(page).getByRole("button", { name: "Keep as is" }).click();
  await expect(t).toHaveValue("ང་ཡིན་པས་ཡག་པོ་འདུག");
  await expect(panel(page).locator(".card-possible")).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
});
