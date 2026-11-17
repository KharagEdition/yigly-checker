// Sign-in and sign-out reach tabs that are already open (audit EXT-1, EXT-4).
import type { BrowserContext } from "@playwright/test";
import { PAGES, expect, test } from "./fixtures";
import { calls, marks, panel, pill, signIn } from "./helpers";

const CHECK = "/v1/grammar/check-v2";

test.beforeEach(async () => {
  await fetch(`${PAGES}/__reset`);
});

/** Signs in the way a user does: popup → website sign-in page → its button. */
async function signInThroughWebsite(context: BrowserContext, extensionId: string) {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const opened = context.waitForEvent("page");
  await popup.getByRole("button", { name: "Sign in" }).click();
  const site = await opened;
  await expect(site.locator("#status")).toHaveText("ready");
  await site.getByRole("button", { name: "Sign in to the Yigly extension" }).click();
  await expect(site.locator("#status")).toHaveText("Signed in. You can close this tab.");
  await site.close();
  await popup.close();
}

test("a tab that showed Sign in can check once the user signed in elsewhere (EXT-1)", async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld, teh cat.");
  await pill(page).click();
  await expect(panel(page)).toContainText("Sign in to Yigly to check your writing.");
  await expect(pill(page)).toHaveClass(/pill-signed_out/);

  await signInThroughWebsite(context, extensionId);

  await page.bringToFront();
  await t.click();
  // The tab heard the sign-in: the pill no longer asks to sign in and the card closed.
  await expect(pill(page)).not.toHaveClass(/pill-signed_out/);
  await expect(panel(page)).toHaveCount(0);
  await pill(page).click();
  await expect(marks(page)).toHaveCount(2);
  expect(await calls(CHECK)).toHaveLength(1);
});

test("a pill click retries after a signed-out answer instead of only showing the card (EXT-1)", async ({ context, worker }) => {
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld, teh cat.");
  await pill(page).click();
  await expect(pill(page)).toHaveClass(/pill-signed_out/);
  // Close the card, then sign in without any signal reaching the tab (tokens written directly).
  await pill(page).click();
  await expect(panel(page)).toHaveCount(0);
  await signIn(worker);
  await pill(page).click();
  await expect(marks(page)).toHaveCount(2);
});

test("signing out in the popup forgets the open tab's fixes (EXT-4)", async ({ context, worker, extensionId }) => {
  await signIn(worker);
  const page = await context.newPage();
  await page.goto(`${PAGES}/textarea.html`);
  const t = page.locator("#t");
  await t.click();
  await t.pressSequentially("Hello wrld, teh cat.");
  await pill(page).click();
  await expect(marks(page)).toHaveCount(2);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByRole("button", { name: "Sign out" }).click();
  await popup.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(popup.getByRole("button", { name: "Sign in" })).toBeVisible();
  await popup.close();

  await page.bringToFront();
  await t.click();
  await expect(marks(page)).toHaveCount(0);
  await expect(pill(page)).toHaveClass(/pill-signed_out/);
  // Coming back to the field does not bring the old fixes back either.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await t.click();
  await expect(marks(page)).toHaveCount(0);
});
