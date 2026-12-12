import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { Popup, allowanceLine, allowanceShare, wordsLine } from "../../../src/ui/Popup";
import { setLang } from "../../../src/i18n";
import type { Ask } from "../../../src/ui/ask";
import type { SiteInfo } from "../../../src/content/site";
import { memoryStorage } from "../helpers/settings";

let host: HTMLElement;
afterEach(() => {
  setLang("en");
  render(null, host);
  host.remove();
});

let mem: ReturnType<typeof memoryStorage>;

async function mount(ask: Ask, site: SiteInfo | null = null, initial: Record<string, unknown> = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  mem = memoryStorage(initial);
  await act(async () => {
    render(<Popup ask={ask} settings={mem.store} site={async () => site} openOptions={() => {}} />, host);
  });
  await act(async () => {});
}

const signedOut = (async (req: { action: string }) => (req.action === "getAccount" ? { ok: true, data: { signedIn: false } } : { ok: true, data: null })) as unknown as Ask;
const toggle = (text: string) => [...host.querySelectorAll("label.toggle")].find((l) => l.textContent?.includes(text))?.querySelector("input") as HTMLInputElement | undefined;

const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name);

describe("Popup", () => {
  it("signed out: offers Sign in, which asks the worker", async () => {
    const ask = vi.fn(async (req: { action: string }) => (req.action === "getAccount" ? { ok: true, data: { signedIn: false } } : { ok: true, data: null })) as unknown as Ask;
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    await mount(ask);
    expect(host.textContent).toContain("Sign in with your Yigly account");
    await act(async () => button("Sign in")!.click());
    expect(ask).toHaveBeenCalledWith({ action: "signIn" });
    close.mockRestore();
  });

  it("signed in: shows account, plan and words; sign out needs a second click", async () => {
    const ask = vi.fn(async (req: { action: string }) =>
      req.action === "getAccount"
        ? { ok: true, data: { signedIn: true, user: { uid: "u", email: "a@b.c", name: "Ann" }, plan: "free", words: { period: "day", used: 1200, limit: 5000 } } }
        : { ok: true, data: null },
    ) as unknown as Ask;
    await mount(ask);
    expect(host.textContent).toContain("Ann");
    expect(host.textContent).toContain("Plan: Free");
    expect(host.textContent).toContain("Words used today: 1,200 of 5,000");
    // As Desktop's Settings → Account: a link to the account page on the website, in a new tab.
    const account = [...host.querySelectorAll("a")].find((a) => a.textContent === "Your account")!;
    expect(account.getAttribute("href")).toMatch(/^https?:\/\/[^/]+\/writing\/profile$/);
    expect(account.getAttribute("target")).toBe("_blank");
    expect(account.getAttribute("rel")).toContain("noopener");
    await act(async () => button("Sign out")!.click());
    expect(ask).not.toHaveBeenCalledWith({ action: "signOut" });
    expect(host.textContent).toContain("also signs you out of Yigly on your other devices");
    await act(async () => button("Sign out everywhere")!.click());
    expect(ask).toHaveBeenCalledWith({ action: "signOut" });
  });

  it("renders server text as text, not HTML", async () => {
    const ask = (async () => ({ ok: true, data: { signedIn: true, user: { uid: "u", email: "x", name: "<img src=x onerror=alert(1)>" } } })) as unknown as Ask;
    await mount(ask);
    expect(host.querySelector("img")).toBeNull();
  });
});

describe("Popup controls", () => {
  it("turns this site off and back on", async () => {
    await mount(signedOut, { host: "mail.example.com", blocked: null });
    const sw = toggle("Check writing on mail.example.com")!;
    expect(sw.checked).toBe(true);
    await act(async () => sw.click());
    await act(async () => {});
    expect((mem.data.settings as { offSites: string[] }).offSites).toEqual(["mail.example.com"]);
    expect(toggle("Check writing on mail.example.com")!.checked).toBe(false);
    await act(async () => toggle("Check writing on mail.example.com")!.click());
    await act(async () => {});
    expect((mem.data.settings as { offSites: string[] }).offSites).toEqual([]);
  });

  it("shows a built-in site as always off, with no switch", async () => {
    await mount(signedOut, { host: "paypal.com", blocked: "payment" });
    expect(host.textContent).toContain("Yigly is always off on paypal.com: banking and payments");
    expect(toggle("Check writing on")).toBeUndefined();
  });

  it("explains pages where Yigly cannot run", async () => {
    await mount(signedOut, null);
    expect(host.textContent).toContain("Yigly can't run on this page");
  });

  it("pause and check-while-I-type are saved; auto-check starts off", async () => {
    await mount(signedOut, { host: "example.com", blocked: null });
    expect(toggle("Check while I type")!.checked).toBe(false);
    await act(async () => toggle("Pause Yigly everywhere")!.click());
    await act(async () => {});
    expect(mem.data.settings).toMatchObject({ paused: true });
    expect(host.textContent).toContain("Paused everywhere");
    expect(toggle("Check writing on example.com")!.disabled).toBe(true);
    await act(async () => toggle("Check while I type")!.click());
    await act(async () => {});
    expect(mem.data.settings).toMatchObject({ paused: true, autoCheck: true });
  });

  it("follows changes made elsewhere (the options page)", async () => {
    await mount(signedOut, { host: "example.com", blocked: null });
    await act(async () => {
      await mem.store.update((s) => ({ ...s, offSites: ["example.com"] }));
    });
    expect(toggle("Check writing on example.com")!.checked).toBe(false);
  });
});

describe("new plans' meter", () => {
  const meter = (shared: boolean, usedPercent = 30) => ({ signedIn: true, allowance: { shared, usedPercent, englishWords: 3800, tibetanSyllables: 600 } });

  it("says English words and Tibetan syllables left: 'and' for separate allowances, 'or' when shared", () => {
    expect(allowanceLine(meter(false))).toBe("≈ 3,800 English words and 600 Tibetan syllables left");
    expect(allowanceLine(meter(true))).toBe("≈ 3,800 English words or 600 Tibetan syllables left");
    expect(allowanceLine({ signedIn: true })).toBeNull();
  });

  it("in Tibetan, with Tibetan digits and no commas", () => {
    setLang("bo");
    expect(allowanceLine(meter(false))).toBe("དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།");
    expect(allowanceLine(meter(true))).toBe("དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་མམ་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།");
  });

  it("fills the bar to usedPercent, kept within 0–1", () => {
    expect(allowanceShare(meter(false, 30))).toBe(0.3);
    expect(allowanceShare(meter(false, 100))).toBe(1);
    expect(allowanceShare({ signedIn: true })).toBe(0);
  });

  it("popup: shows one bar and the words left instead of the words line, with no prices", async () => {
    const ask = (async (req: { action: string }) =>
      req.action === "getAccount"
        ? { ok: true, data: { signedIn: true, user: { uid: "u", email: "a@b.c", name: "Ann" }, plan: "starter", words: { period: "month", used: 1200, limit: 5000 }, allowance: { shared: true, usedPercent: 42, englishWords: 3800, tibetanSyllables: 600 } } }
        : { ok: true, data: null }) as unknown as Ask;
    await mount(ask);
    expect(host.textContent).toContain("Plan: Starter");
    expect(host.textContent).toContain("≈ 3,800 English words or 600 Tibetan syllables left");
    expect(host.textContent).not.toContain("Words used");
    expect(host.textContent).not.toMatch(/[$€£]/);
    const bars = host.querySelectorAll(".allowance .meter i");
    expect(bars).toHaveLength(1);
    expect((bars[0] as HTMLElement).style.width).toBe("42%");
  });

  it("popup: without the meter, shows the words line as before and no bar", async () => {
    const ask = (async (req: { action: string }) =>
      req.action === "getAccount" ? { ok: true, data: { signedIn: true, user: { uid: "u", email: "a@b.c" }, plan: "free", words: { period: "day", used: 5, limit: 50 } } } : { ok: true, data: null }) as unknown as Ask;
    await mount(ask);
    expect(host.textContent).toContain("Words used today: 5 of 50");
    expect(host.querySelector(".allowance")).toBeNull();
    expect(host.textContent).not.toContain("Tibetan syllables left");
  });
});

describe("wordsLine", () => {
  it("handles monthly and unlimited plans", () => {
    expect(wordsLine({ signedIn: true, words: { period: "month", used: 5, limit: 200000 } })).toBe("Words used this month: 5 of 200,000");
    expect(wordsLine({ signedIn: true, words: { period: "day", used: 5, limit: null } })).toBe("Words used today: 5");
    expect(wordsLine({ signedIn: true })).toBeNull();
  });
});
