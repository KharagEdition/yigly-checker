import { describe, expect, it } from "vitest";
import { asLocale, BO_FROM_WEBSITE, buildDateLabel, CORE_SENTENCES, coreText, localNumber, MESSAGES, translate, type MessageKey } from "./i18n";
import { pillLabel, typeLabel } from "./labels";
import { problemText } from "./dictionary";

const TIBETAN = /[ༀ-࿿]/;
/** Keys whose Tibetan is the same as the English on purpose (a brand, a number, a developer-only button). */
const SAME_IN_BOTH: MessageKey[] = ["pill.aria", "set.devSignIn"];
/** Keys whose Tibetan is only punctuation (the word sits between them). */
const PUNCTUATION_ONLY: MessageKey[] = ["dict.addedBefore"];

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("messages", () => {
  const keys = Object.keys(MESSAGES.en) as MessageKey[];

  it("has a Tibetan message for every English key, and no extra ones", () => {
    expect(Object.keys(MESSAGES.bo).sort()).toEqual([...keys].sort());
    for (const k of keys) expect(MESSAGES.bo[k].trim(), k).not.toBe("");
  });

  it("writes every Tibetan message in Tibetan (not English left behind)", () => {
    for (const k of keys) {
      if (SAME_IN_BOTH.includes(k) || PUNCTUATION_ONLY.includes(k)) continue;
      expect(MESSAGES.bo[k], k).toMatch(TIBETAN);
      expect(MESSAGES.bo[k], k).not.toBe(MESSAGES.en[k]);
    }
  });

  it("keeps the same {placeholders} in both languages", () => {
    for (const k of keys) expect(placeholders(MESSAGES.bo[k]), k).toEqual(placeholders(MESSAGES.en[k]));
  });

  it("lists only real keys as taken from the website", () => {
    for (const k of BO_FROM_WEBSITE) expect(MESSAGES.bo[k], k).toBeTruthy();
  });

  it("fills in values and falls back to English for an unknown language", () => {
    expect(translate("en", "panel.countN", { n: 3 })).toBe("3 suggestions");
    expect(translate("bo", "panel.countN", { n: "༣" })).toBe("གྲོས་འགོ་ ༣");
    expect(asLocale("fr")).toBe("en");
    expect(asLocale("bo")).toBe("bo");
  });

  it("writes counts in Tibetan digits in Tibetan", () => {
    expect(localNumber("bo", 1234)).toBe("༡༢༣༤");
    expect(localNumber("en", 1234)).toBe("1,234");
  });

  it("names the pill, issue types and dictionary problems in both languages", () => {
    expect(pillLabel("found", 3)).toBe("3 fixes");
    expect(pillLabel("found", 3, "bo")).toMatch(TIBETAN);
    expect(typeLabel("word_choice", "bo")).toBe("ཚིག་གདམ།");
    expect(problemText("has_space", "bo")).toMatch(TIBETAN);
    expect(problemText("list_full:5000", "bo")).toContain("5000");
  });
});

/** Every Rust source file of the core, as one text. */
const RUST = Object.values(import.meta.glob<string>("../../src-tauri/src/**/*.rs", { query: "?raw", import: "default", eager: true })).join("\n");

describe("sentences from the core", () => {
  it("knows only sentences the core really sends (so a changed Rust string is noticed)", () => {
    expect(RUST.length).toBeGreaterThan(10_000);
    // The windows' own fallback (lib/ipc.ts errorText) is not in Rust.
    const own = ["Something went wrong. Try again."];
    for (const s of CORE_SENTENCES) if (!own.includes(s)) expect(RUST, s).toContain(JSON.stringify(s).slice(1, -1));
  });

  it("shows them in Tibetan, and anything unknown as sent", () => {
    for (const s of CORE_SENTENCES) expect(coreText("bo", s), s).toMatch(TIBETAN);
    expect(coreText("bo", "Fixed 2. 1 couldn't be changed here; they're still in the list.")).toContain("2");
    expect(coreText("bo", "This works on up to 3,000 characters. Shorten the text or split it, then try again.")).toContain("3000");
    expect(coreText("bo", "Can't reach Yigly. Check your connection. (dns error)")).toMatch(TIBETAN);
    expect(coreText("bo", "Some new server message")).toBe("Some new server message");
    expect(coreText("en", "Nothing to undo.")).toBe("Nothing to undo.");
  });

  it("uses the server's error code when there is one", () => {
    expect(coreText("bo", "Out of words", "WORD_LIMIT_REACHED")).toMatch(TIBETAN);
    expect(coreText("en", "Out of words", "WORD_LIMIT_REACHED")).toBe("Out of words");
  });

  it("has the two messages of a failed repeat (network, AI slow) in both languages", () => {
    const net = "Couldn't reach Yigly. Check your connection and try again.";
    const slow = "The AI was slow to answer. Please try again.";
    expect(coreText("en", net)).toBe(net);
    expect(coreText("en", slow, "AI_TIMEOUT")).toBe(slow);
    expect(coreText("bo", net)).toBe(MESSAGES.bo["core.noConnection"]);
    expect(coreText("bo", slow, "REQUEST_FAILED")).toBe(MESSAGES.bo["core.aiSlow"]);
    for (const code of ["AI_TIMEOUT", "AI_UNAVAILABLE", "AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE"]) {
      expect(coreText("bo", "any server words", code), code).toBe(MESSAGES.bo["core.aiSlow"]);
    }
  });
});

describe("buildDateLabel", () => {
  it("writes the build date as day, short month and year in English", () => {
    expect(buildDateLabel("en", "2026-11-30")).toBe("30 Nov 2026");
    expect(buildDateLabel("en", "2027-01-05")).toBe("5 Jan 2027");
  });

  it("writes year, month and day with Tibetan digits in Tibetan", () => {
    expect(buildDateLabel("bo", "2026-11-30")).toBe("སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠");
  });

  it("shows anything that is not a date as given", () => {
    expect(buildDateLabel("en", "unknown")).toBe("unknown");
    expect(buildDateLabel("en", "2026-13-01")).toBe("2026-13-01");
  });
});


describe("macOS wording (key.mac)", () => {
  const keys = Object.keys(MESSAGES.en) as MessageKey[];
  const macKeys = keys.filter((k) => k.endsWith(".mac"));

  it("gives every .mac key a base key (the Windows text)", () => {
    expect(macKeys.length).toBeGreaterThan(0);
    for (const k of macKeys) expect(keys, k).toContain(k.slice(0, -4));
  });

  it("names macOS things on macOS, in both languages", () => {
    expect(translate("en", "set.atLogin", undefined, "macos")).toBe("Open Yigly at login");
    expect(translate("en", "set.language.hint", undefined, "macos")).toMatch(/menu bar.*macOS language/);
    expect(translate("bo", "set.language.hint", undefined, "macos")).toContain("macOS");
    expect(translate("bo", "set.atLogin", undefined, "macos")).toBe(MESSAGES.bo["set.atLogin.mac"]);
  });

  it("leaves the Windows text exactly as it was (and on Linux, or with no OS)", () => {
    for (const os of ["windows", "linux", undefined] as const) {
      expect(translate("en", "set.atLogin", undefined, os)).toBe("Start Yigly when I sign in to the computer");
      expect(translate("en", "set.language.hint", undefined, os)).toMatch(/the tray.*the Windows language/);
      expect(translate("bo", "set.language.hint", undefined, os)).toBe(MESSAGES.bo["set.language.hint"]);
    }
  });

  it("falls back to the base key when a key has no macOS wording", () => {
    expect(translate("en", "set.showPill", undefined, "macos")).toBe("Show the Yigly pill");
    expect(translate("bo", "panel.countN", { n: "༣" }, "macos")).toBe("གྲོས་འགོ་ ༣");
  });

  it("names no Windows-only thing in a macOS message", () => {
    for (const locale of ["en", "bo"] as const) {
      for (const k of keys) {
        if (k.endsWith(".mac")) continue;
        const text = translate(locale, k, undefined, "macos");
        expect(text, `${locale} ${k}`).not.toMatch(/\bWindows\b|\btray\b|\btaskbar\b|Ctrl\+/);
      }
    }
  });

  it("says the core's Ctrl+Z sentences with ⌘Z on macOS only", () => {
    expect(coreText("en", "Use Ctrl+Z in the app.", null, "macos")).toBe("Use ⌘Z in the app.");
    expect(coreText("bo", "Use Ctrl+Z in the app.", null, "macos")).toContain("⌘Z");
    expect(coreText("en", "Yigly couldn't finish this change, and your text is partly changed. Use Ctrl+Z in the app.", null, "macos")).toMatch(/⌘Z/);
    expect(coreText("en", "Use Ctrl+Z in the app.")).toBe("Use Ctrl+Z in the app.");
    expect(coreText("bo", "Use Ctrl+Z in the app.", null, "windows")).toContain("Ctrl+Z");
    // Other sentences: English as sent, Tibetan translated, as on Windows.
    expect(coreText("en", "Nothing to undo.", null, "macos")).toBe("Nothing to undo.");
    expect(coreText("bo", "Nothing to undo.", null, "macos")).toMatch(TIBETAN);
  });
});

describe("plan names in Tibetan", () => {
  it("are translated, not left in English", () => {
    for (const [key, value] of Object.entries(MESSAGES.bo)) expect(value, key).not.toMatch(/(Free|Starter|Premium)/);
  });
});
