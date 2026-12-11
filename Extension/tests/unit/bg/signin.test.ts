import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { HELLO, MAX_PENDING, SIGNIN, STATE_TTL_MS, fromWebsite, handleExternal, newState, sameState, startSignIn } from "../../../src/bg/signin";

const SITE = "https://site.test.invalid";
const PAGE = { origin: SITE, url: `${SITE}/extension-signin?state=x` };

async function begin(now = 1_000) {
  const url = await startSignIn(SITE, now);
  return new URL(url).searchParams.get("state")!;
}

beforeEach(() => {
  fakeBrowser.reset();
});

describe("state", () => {
  it("is long, url-safe and different every time", () => {
    const a = newState();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newState()).not.toBe(a);
  });

  it("compares exactly", () => {
    expect(sameState("abc", "abc")).toBe(true);
    expect(sameState("abc", "abd")).toBe(false);
    expect(sameState("abc", "abcd")).toBe(false);
  });

  it("opens the website's sign-in page with the state in the URL and nothing else", async () => {
    const url = new URL(await startSignIn(SITE));
    expect(url.origin + url.pathname).toBe(`${SITE}/extension-signin`);
    expect([...url.searchParams.keys()]).toEqual(["state"]);
  });
});

describe("fromWebsite", () => {
  it("accepts only the exact website origin and sign-in page", () => {
    expect(fromWebsite(PAGE, SITE)).toBe(true);
    expect(fromWebsite({ origin: SITE, url: `${SITE}/extension-signin/` }, SITE)).toBe(true);
    expect(fromWebsite({ origin: "https://evil.invalid", url: `${SITE}/extension-signin` }, SITE)).toBe(false);
    expect(fromWebsite({ origin: SITE, url: `${SITE}/editor` }, SITE)).toBe(false);
    expect(fromWebsite({ origin: "https://site.test.invalid.evil.invalid", url: "https://site.test.invalid.evil.invalid/extension-signin" }, SITE)).toBe(false);
    expect(fromWebsite({ origin: SITE }, SITE)).toBe(false);
    expect(fromWebsite({}, SITE)).toBe(false);
  });

  it("accepts the sign-in page on any listed origin, with origin and URL agreeing", () => {
    const both = ["https://yigly.app", "https://yiglychecker.kharagedition.com"];
    expect(fromWebsite({ origin: "https://yigly.app", url: "https://yigly.app/extension-signin?state=x" }, both)).toBe(true);
    expect(
      fromWebsite({ origin: "https://yiglychecker.kharagedition.com", url: "https://yiglychecker.kharagedition.com/extension-signin" }, both),
    ).toBe(true);
    // Origin and URL from different listed hosts, an unlisted host, or a look-alike: refused.
    expect(fromWebsite({ origin: "https://yigly.app", url: "https://yiglychecker.kharagedition.com/extension-signin" }, both)).toBe(false);
    expect(fromWebsite({ origin: "https://www.yigly.app", url: "https://www.yigly.app/extension-signin" }, both)).toBe(false);
    expect(fromWebsite({ origin: "https://yigly.app.evil.invalid", url: "https://yigly.app.evil.invalid/extension-signin" }, both)).toBe(false);
    expect(fromWebsite({ origin: "http://yigly.app", url: "http://yigly.app/extension-signin" }, both)).toBe(false);
    expect(fromWebsite({ origin: "https://yigly.app", url: "https://yigly.app/writing" }, both)).toBe(false);
    expect(fromWebsite({ url: "https://yigly.app/extension-signin" }, both)).toBe(false);
    expect(fromWebsite({ origin: "https://yigly.app", url: "https://yigly.app/extension-signin" }, [])).toBe(false);
  });
});

describe("handleExternal", () => {
  it("answers hello only for the pending state", async () => {
    const state = await begin();
    const login = vi.fn(async () => true);
    expect(await handleExternal({ type: HELLO, state }, PAGE, SITE, login, 2_000)).toEqual({ ok: true });
    expect((await handleExternal({ type: HELLO, state: `${state}x` }, PAGE, SITE, login, 2_000)).ok).toBe(false);
    expect(login).not.toHaveBeenCalled();
  });

  it("logs in once with the token, then the state is spent", async () => {
    const state = await begin();
    const login = vi.fn(async () => true);
    expect(await handleExternal({ type: SIGNIN, state, firebaseToken: "ey.t" }, PAGE, SITE, login, 2_000)).toEqual({ ok: true });
    expect(login).toHaveBeenCalledWith("ey.t");
    const again = await handleExternal({ type: SIGNIN, state, firebaseToken: "ey.t" }, PAGE, SITE, login, 2_000);
    expect(again.ok).toBe(false);
    expect(login).toHaveBeenCalledTimes(1);
  });

  it("refuses another origin and does not spend the state", async () => {
    const state = await begin();
    const login = vi.fn(async () => true);
    const evil = { origin: "https://evil.invalid", url: "https://evil.invalid/extension-signin" };
    expect((await handleExternal({ type: SIGNIN, state, firebaseToken: "t" }, evil, SITE, login, 2_000)).ok).toBe(false);
    expect(login).not.toHaveBeenCalled();
    expect((await handleExternal({ type: HELLO, state }, PAGE, SITE, login, 2_000)).ok).toBe(true);
  });

  it("refuses an expired state", async () => {
    const state = await begin(1_000);
    const login = vi.fn(async () => true);
    const late = 1_000 + STATE_TTL_MS + 1;
    expect((await handleExternal({ type: SIGNIN, state, firebaseToken: "t" }, PAGE, SITE, login, late)).ok).toBe(false);
    expect(login).not.toHaveBeenCalled();
  });

  it("refuses when no sign-in was started", async () => {
    const login = vi.fn(async () => true);
    expect((await handleExternal({ type: SIGNIN, state: "a".repeat(43), firebaseToken: "t" }, PAGE, SITE, login)).ok).toBe(false);
  });

  it("refuses malformed messages", async () => {
    const state = await begin();
    const login = vi.fn(async () => true);
    for (const bad of [null, "x", { type: SIGNIN, state }, { type: SIGNIN, state, firebaseToken: "" }, { type: "other", state }, { type: SIGNIN, state, firebaseToken: "t".repeat(9000) }]) {
      expect((await handleExternal(bad, PAGE, SITE, login, 2_000)).ok).toBe(false);
    }
    expect(login).not.toHaveBeenCalled();
  });

  it("a second Sign in click keeps the first page working (EXT-18)", async () => {
    const first = await begin(1_000);
    const second = await begin(1_500);
    const login = vi.fn(async () => true);
    expect((await handleExternal({ type: HELLO, state: first }, PAGE, SITE, login, 2_000)).ok).toBe(true);
    expect((await handleExternal({ type: HELLO, state: second }, PAGE, SITE, login, 2_000)).ok).toBe(true);
    expect(await handleExternal({ type: SIGNIN, state: first, firebaseToken: "t" }, PAGE, SITE, login, 2_000)).toEqual({ ok: true });
    // One sign-in finishes every waiting page.
    expect((await handleExternal({ type: HELLO, state: second }, PAGE, SITE, login, 2_000)).ok).toBe(false);
    expect(login).toHaveBeenCalledTimes(1);
  });

  it("keeps at most MAX_PENDING waiting states, the newest ones", async () => {
    const states: string[] = [];
    for (let i = 0; i <= MAX_PENDING; i++) states.push(await begin(1_000 + i));
    const login = vi.fn(async () => true);
    expect((await handleExternal({ type: HELLO, state: states[0] }, PAGE, SITE, login, 2_000)).ok).toBe(false);
    expect((await handleExternal({ type: HELLO, state: states[MAX_PENDING] }, PAGE, SITE, login, 2_000)).ok).toBe(true);
    expect((await handleExternal({ type: HELLO, state: states[1] }, PAGE, SITE, login, 2_000)).ok).toBe(true);
  });

  it("an expired state does not keep a newer one from working", async () => {
    const old = await begin(1_000);
    const fresh = await begin(1_000 + STATE_TTL_MS);
    const login = vi.fn(async () => true);
    const t = 1_000 + STATE_TTL_MS + 1;
    expect((await handleExternal({ type: HELLO, state: old }, PAGE, SITE, login, t)).ok).toBe(false);
    expect((await handleExternal({ type: HELLO, state: fresh }, PAGE, SITE, login, t)).ok).toBe(true);
  });

  it("spends the state even when the login fails", async () => {
    const state = await begin();
    const login = vi.fn(async () => false);
    expect(await handleExternal({ type: SIGNIN, state, firebaseToken: "t" }, PAGE, SITE, login, 2_000)).toEqual({ ok: false, error: "login" });
    expect((await handleExternal({ type: HELLO, state }, PAGE, SITE, login, 2_000)).ok).toBe(false);
  });
});
