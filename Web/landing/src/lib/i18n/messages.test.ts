import { describe, expect, it } from "vitest";
import { localeProblems } from "./check";
import { siteMessages } from "./messages/site";
import { editorMessages } from "./messages/editor";
import { profileMessages } from "./messages/profile";
import { authMessages } from "./messages/auth";
import { feedbackMessages } from "./messages/feedback";
import { handoffMessages } from "./messages/handoff";
import { dictionaryMessages } from "./messages/dictionary";
import { toolMessages } from "./messages/tools";
import { TOOLS, toolNameKey } from "@/data/tools";

const AREAS = {
  site: siteMessages,
  editor: editorMessages,
  profile: profileMessages,
  auth: authMessages,
  feedback: feedbackMessages,
  handoff: handoffMessages,
  dictionary: dictionaryMessages,
  tools: toolMessages,
} as const;

/** Latin script on purpose: brand, plan, store and device names. */
const NAMES = [
  "feature.humanizer.title",
  "feature.humanizer.label",
  "pricing.free.name",
  "pricing.starter.name",
  "pricing.premium.name",
  "pricing.enterprise.name",
  "plan.free",
  "plan.starter",
  "plan.premium",
  "footer.android",
  "footer.iphone",
  "profile.heard.facebook_instagram",
  "profile.heard.youtube",
  "profile.heard.play_store",
  "profile.heard.app_store",
  "profile.device.android",
  "profile.device.iphone",
];

/** English on purpose: email subjects read by the support team, and the licence notices link. */
const ENGLISH_BY_DESIGN = ["pricing.upgradeSubject", "contact.mailSubject", "footer.notices"];

/** Empty in Tibetan on purpose: word order puts the brand name first in the hero title. */
const EMPTY_BY_DESIGN = ["hero.titleBefore"];

/**
 * Waiting for a native Tibetan translator (marked TODO(bo-review) in their files: "Do not
 * machine-translate"). Shrink this list as translations arrive; never add a key to hide new English.
 */
const AWAITING_TRANSLATOR = [
  ...Object.keys(feedbackMessages.en),
  "profile.deleteTitle",
  "profile.cancel",
  "profile.deleteBody",
  "profile.exportHint",
  ...Object.keys(profileMessages.en).filter((k) => k.startsWith("profile.del.")),
];

const ENGLISH_OK = new Set([...NAMES, ...ENGLISH_BY_DESIGN, ...EMPTY_BY_DESIGN, ...AWAITING_TRANSLATOR]);

describe("Tibetan messages", () => {
  it.each(Object.entries(AREAS))("%s: every English key has a Tibetan value", (_area, messages) => {
    expect(localeProblems(messages.en, messages.bo, ENGLISH_OK)).toEqual([]);
  });

  it("no key is defined in two areas (a later area would silently win)", () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const [area, messages] of Object.entries(AREAS)) {
      for (const key of Object.keys(messages.en)) {
        if (seen.has(key)) dupes.push(`${key} (${seen.get(key)} and ${area})`);
        seen.set(key, area);
      }
    }
    expect(dupes).toEqual([]);
  });

  it("the allow-list only names keys that exist and are still in Latin script", () => {
    const all = Object.fromEntries(Object.values(AREAS).flatMap((m) => Object.entries(m.bo))) as Record<string, string>;
    const stale = [...ENGLISH_OK].filter((k) => !(k in all) || /[ༀ-࿿]/.test(all[k]));
    // (EMPTY_BY_DESIGN keys are empty, so they pass this check too.)
    expect(stale).toEqual([]);
  });
});

describe("tool names", () => {
  it("every tool page has a short name in both languages", () => {
    const missing = TOOLS.map((t) => toolNameKey(t.slug)).filter((k) => !(k in toolMessages.en) || !(k in toolMessages.bo));
    expect(missing).toEqual([]);
  });

  it("the English short name matches the tool data", () => {
    for (const t of TOOLS) expect((toolMessages.en as Record<string, string>)[toolNameKey(t.slug)]).toBe(t.name);
  });
});

describe("localeProblems", () => {
  const en = { "a.hello": "Hello {name}", "a.bye": "Goodbye" };

  it("fails when a Tibetan key is missing", () => {
    expect(localeProblems(en, { "a.hello": "བཀྲ་ཤིས་བདེ་ལེགས། {name}" })).toEqual(["missing: a.bye"]);
  });

  it("fails when the Tibetan value is still English, empty or loses a placeholder", () => {
    expect(localeProblems(en, { "a.hello": "བཀྲ་ཤིས་བདེ་ལེགས།", "a.bye": "Goodbye" })).toEqual([
      "placeholders differ: a.hello",
      'not Tibetan: a.bye = "Goodbye"',
    ]);
    expect(localeProblems({ x: "X" }, { x: " " })).toEqual(["empty: x"]);
  });

  it("allows listed Latin-script values and reports unknown keys", () => {
    expect(localeProblems(en, { "a.hello": "{name} ལ་བཀྲ་ཤིས།", "a.bye": "Goodbye", "a.extra": "x" }, new Set(["a.bye"]))).toEqual([
      "unknown: a.extra",
    ]);
  });
});
