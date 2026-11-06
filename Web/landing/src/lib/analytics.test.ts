import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// WEB-8: analytics waits for consent, sends nothing when it is off, and the anonId is not
// shared between signed-out browsing and an account.

vi.mock("./config", () => ({ API_BASE_URL: "http://localhost:9" }));
let token: string | null = null;
vi.mock("./auth", () => ({ getAccessToken: () => token }));

type Analytics = typeof import("./analytics");
let a: Analytics;
let fetchMock: ReturnType<typeof vi.fn>;

interface Sent {
  auth?: string;
  body: { anonId?: string; sessionId: string; events: { event: string }[] };
}
function sent(): Sent[] {
  return fetchMock.mock.calls.map(([, init]) => ({
    auth: (init.headers as Record<string, string>).Authorization,
    body: JSON.parse(init.body as string),
  }));
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  localStorage.clear();
  token = null;
  Object.defineProperty(navigator, "globalPrivacyControl", { value: undefined, configurable: true });
  fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("fetch", fetchMock);
  a = await import("./analytics");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("consent gate", () => {
  it("sends nothing before the sign-in state is known", () => {
    a.track("screen_viewed");
    a.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed out: sends without a token", () => {
    a.setAnalyticsUser(null);
    a.track("screen_viewed");
    a.flush();
    expect(sent()).toHaveLength(1);
    expect(sent()[0].auth).toBeUndefined();
    expect(sent()[0].body.anonId).toBeTruthy();
  });

  it("signed out with Global Privacy Control: sends nothing and keeps no id", () => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
    a.setAnalyticsUser(null);
    a.track("screen_viewed");
    a.flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("yigly.anonId")).toBeNull();
    expect(a.getAnonId()).toBeUndefined();
  });

  it("signed in: waits for the profile, then sends with consent on", () => {
    token = "tok";
    a.setAnalyticsUser("u1");
    a.track("screen_viewed");
    a.flush();
    expect(fetchMock).not.toHaveBeenCalled();
    a.setAnalyticsConsent(true);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].auth).toBe("Bearer tok");
    expect(sent()[0].body.events.map((e) => e.event)).toEqual(["screen_viewed"]);
  });

  it("consent off: drops the queue, deletes the ids and sends nothing later", () => {
    a.setAnalyticsUser(null);
    a.track("screen_viewed");
    a.flush();
    expect(localStorage.getItem("yigly.anonId")).not.toBeNull();
    fetchMock.mockClear();

    token = "tok";
    a.setAnalyticsUser("u1");
    a.track("cta_clicked");
    a.setAnalyticsConsent(false);
    a.track("screen_viewed");
    a.trackAppOpened();
    a.flush();
    vi.advanceTimersByTime(60_000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("yigly.anonId")).toBeNull();
    expect(localStorage.getItem("yigly.session")).toBeNull();
    expect(a.getAnonId()).toBeUndefined();
  });
});

describe("anonId rotation", () => {
  it("a new id on sign-in, another on sign-out; signed-out events never carry the token", () => {
    a.setAnalyticsUser(null);
    a.track("screen_viewed");
    a.flush();
    const before = sent()[0].body;

    // Sign-in: queued signed-out events go first, with the old ids and no token.
    a.track("cta_clicked");
    token = "tok";
    a.setAnalyticsUser("u1");
    const handover = sent()[1];
    expect(handover.auth).toBeUndefined();
    expect(handover.body.anonId).toBe(before.anonId);
    expect(handover.body.events.map((e) => e.event)).toEqual(["cta_clicked"]);

    a.setAnalyticsConsent(true);
    a.track("screen_viewed");
    a.flush();
    const signedIn = sent()[2].body;
    expect(signedIn.anonId).not.toBe(before.anonId);
    expect(signedIn.sessionId).not.toBe(before.sessionId);

    token = null;
    a.setAnalyticsUser(null);
    a.track("screen_viewed");
    a.flush();
    const after = sent().at(-1)!.body;
    expect(after.anonId).not.toBe(signedIn.anonId);
    expect(after.anonId).not.toBe(before.anonId);
  });

  it("another account gets another id", () => {
    a.setAnalyticsUser("u1");
    a.setAnalyticsConsent(true);
    const one = a.getAnonId();
    a.setAnalyticsUser("u2");
    a.setAnalyticsConsent(true);
    expect(a.getAnonId()).not.toBe(one);
  });

  it("replaces the old permanent id from earlier builds", () => {
    localStorage.setItem("yigly.anonId", "11111111-1111-4111-8111-111111111111");
    a.setAnalyticsUser(null);
    expect(a.getAnonId()).not.toBe("11111111-1111-4111-8111-111111111111");
  });
});

describe("analyticsAllowed", () => {
  it("follows the switch, off by default under 18", () => {
    expect(a.analyticsAllowed({})).toBe(true);
    expect(a.analyticsAllowed({ consent: { analytics: false } })).toBe(false);
    expect(a.analyticsAllowed({ ageGroup: "under_18" })).toBe(false);
    expect(a.analyticsAllowed({ ageGroup: "under_18", consent: { analytics: true } })).toBe(true);
  });
});
