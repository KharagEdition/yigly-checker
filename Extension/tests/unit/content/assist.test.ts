// Selection assist in the page (content/assist.ts) on a real textarea: what is sent and when, the
// Premium gate, the tabs, apply / Undo, and how the popup closes. SELECTION-ASSIST.md §1, §3.6, §5.
import { afterEach, describe, expect, it } from "vitest";
import { IDEMPOTENCY_KEY, type WorkerRequest, type WorkerResult } from "../../../src/bg/wire";
import { AI_RETRY_MS } from "../../../src/core/retry";
import { MAX_SELECTION_CHARS } from "../../../src/core/selection";
import { assistOn, flush, trusted, type Answer } from "../helpers/assist";

const TEXT = "Keep this. i has a apple. Keep that.";
const SEL = { start: 11, end: 25 }; // "i has a apple."

const opened: { cleanup: () => void }[] = [];
afterEach(() => {
  for (const h of opened.splice(0)) h.cleanup();
});

/** A Premium account's worker: Fix finds "has" and "a"; the tools echo the text. */
function premiumWorker(over: Partial<Record<WorkerRequest["action"], (req: WorkerRequest) => WorkerResult<unknown>>> = {}): Answer {
  return (req) => {
    const custom = over[req.action];
    if (custom) return custom(req);
    switch (req.action) {
      case "assistAccess":
        return { ok: true, data: { premium: true } };
      case "check": {
        const text = req.text;
        const at = text.indexOf("has a apple");
        const corrections =
          at < 0
            ? []
            : [
                { error_type: "grammar", original: "has", replacement: "have", start_index: at, end_index: at + 3, explanation: "Verb.", confidence: 0.9 },
                { error_type: "grammar", original: "a", replacement: "an", start_index: at + 4, end_index: at + 5, explanation: "Article.", confidence: 0.9 },
              ];
        // As the server: only the fixes inside the range.
        const sel = req.selection ?? { start: 0, end: text.length };
        const inside = corrections.filter((c) => c.start_index >= sel.start && c.end_index <= sel.end);
        return { ok: true, data: { answer: { original: text, corrections: inside, selection: req.selection }, requestId: "r-check" } };
      }
      case "rewrite":
        return { ok: true, data: { versions: [`Formal: ${req.text}`, `Formal 2: ${req.text}`], requestId: "r" } };
      case "translate":
        return { ok: true, data: { versions: [`[${req.target}] ${req.text}`], requestId: "r" } };
      case "humanize":
        return { ok: true, data: { versions: [`Human: ${req.text}`], requestId: "r" } };
      default:
        return { ok: true, data: null };
    }
  };
}

function setup(answer: Answer = premiumWorker(), text = TEXT, settings = {}) {
  const h = assistOn(text, answer, settings);
  opened.push(h);
  return h;
}

const sent = (h: ReturnType<typeof setup>) => h.asks.filter((a) => a.action !== "assistAccess");

async function openOn(h: ReturnType<typeof setup>, sel = SEL) {
  await h.select(sel.start, sel.end);
  h.assist.buttonClick(trusted);
  await flush();
}

describe("the button", () => {
  it("shows after the selection settles; nothing is sent (only the worker's memory is asked)", async () => {
    const h = setup();
    await h.select(SEL.start, SEL.end);
    expect(h.assist.state.button).toEqual(SEL);
    expect(h.asks).toEqual([{ action: "assistAccess", fetch: false }]);
    expect(h.assist.state.open).toBe(false);
  });

  it("no button for an empty, whitespace-only or too long selection", async () => {
    const h = setup(premiumWorker(), `a   b ${"x".repeat(MAX_SELECTION_CHARS + 1)}`);
    await h.select(1, 1);
    expect(h.assist.state.button).toBeNull();
    await h.select(1, 4);
    expect(h.assist.state.button).toBeNull();
    await h.select(6, 6 + MAX_SELECTION_CHARS + 1);
    expect(h.assist.state.button).toBeNull();
    expect(sent(h)).toEqual([]);
  });

  it("goes when the selection collapses or the user types", async () => {
    const h = setup();
    await h.select(SEL.start, SEL.end);
    await h.select(3, 3);
    expect(h.assist.state.button).toBeNull();
    await h.select(SEL.start, SEL.end);
    h.type(`${TEXT}!`);
    expect(h.assist.state.button).toBeNull();
  });

  it("carries a crown for Free and Starter", async () => {
    const h = setup(premiumWorker({ assistAccess: () => ({ ok: true, data: { premium: false } }) }));
    await h.select(SEL.start, SEL.end);
    // jsdom has no layout, so the button's place is not known; the crown flag is on the state.
    expect(h.assist.state.premium).toBe(false);
  });

  it("a button click a page script made does nothing", async () => {
    const h = setup();
    await h.select(SEL.start, SEL.end);
    h.assist.buttonClick({ isTrusted: false } as MouseEvent);
    await flush();
    expect(h.assist.state.open).toBe(false);
    expect(sent(h)).toEqual([]);
  });
});

describe("Free and Starter: the upgrade view, and no request", () => {
  it("known Free: the popup shows the upgrade view; tabs do nothing; See plans opens the pricing page", async () => {
    const h = setup(premiumWorker({ assistAccess: () => ({ ok: true, data: { premium: false } }) }));
    await openOn(h);
    const p = h.view().popup!;
    expect(p.upgrade).toBe(true);
    h.assist.actions.setTab("rewrite");
    h.assist.actions.run("rewrite", "formal", false, trusted);
    h.assist.actions.run("humanize", "natural", false, trusted);
    await flush();
    expect(sent(h)).toEqual([]);
    h.assist.actions.plans();
    expect(h.openPlans).toHaveBeenCalledTimes(1);
  });

  it("not known yet: the plan is read (no text), then the upgrade view, and no check is sent", async () => {
    const asked: boolean[] = [];
    const h = setup(
      premiumWorker({
        assistAccess: (req) => {
          asked.push((req as { fetch: boolean }).fetch);
          return { ok: true, data: { premium: (req as { fetch: boolean }).fetch ? false : null } };
        },
      }),
    );
    await openOn(h);
    expect(asked).toEqual([false, true]);
    expect(h.view().popup!.upgrade).toBe(true);
    expect(sent(h)).toEqual([]);
  });

  it("403 PREMIUM_REQUIRED on Fix (the plan changed): the upgrade view", async () => {
    const h = setup(
      premiumWorker({ check: () => ({ ok: false, error: { kind: "premium_required", code: "PREMIUM_REQUIRED", message: "Selection assist is available on the Premium plan." } }) }),
    );
    await openOn(h);
    expect(h.view().popup!.upgrade).toBe(true);
    expect(h.assist.state.premium).toBe(false);
  });

  it("403 PREMIUM_REQUIRED on Humanize: the upgrade view", async () => {
    const h = setup(premiumWorker({ humanize: () => ({ ok: false, error: { kind: "premium_required", code: "PREMIUM_REQUIRED" } }) }));
    await openOn(h);
    h.assist.actions.setTab("humanize");
    h.assist.actions.run("humanize", "natural", false, trusted);
    await flush();
    expect(h.view().popup!.upgrade).toBe(true);
  });

  it("signed out: the popup asks to sign in", async () => {
    const h = setup(premiumWorker({ assistAccess: (req) => ((req as { fetch: boolean }).fetch ? { ok: false, error: { kind: "signed_out" } } : { ok: true, data: { premium: null } }) }));
    await openOn(h);
    expect(h.view().popup!.signedOut).toBe(true);
    expect(sent(h)).toEqual([]);
  });
});

describe("Fix, the tools, apply and Undo", () => {
  it("Fix runs when the popup opens: the selection's offsets, the cards, Accept all, the range follows, Undo puts it back", async () => {
    const h = setup();
    await openOn(h);
    expect(sent(h)).toEqual([{ action: "check", text: TEXT, selection: SEL, key: expect.any(String) }]);
    const fix = h.view().popup!.fix;
    expect(fix.cards.map((c) => `${c.original}→${c.replacement}`)).toEqual(["has→have", "a→an"]);
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    expect(h.ta.value).toBe("Keep this. i have an apple. Keep that.");
    expect(h.assist.state.range).toEqual({ start: 11, end: 27 });
    const p = h.view().popup!;
    expect(p.fix.applied).toBe(true);
    expect(p.canUndo).toBe(true);
    h.assist.actions.undo(trusted);
    await flush(12);
    expect(h.ta.value).toBe(TEXT);
    expect(h.assist.state.range).toEqual(SEL);
    // The Fix result comes back with Undo.
    expect(h.view().popup!.fix.cards).toHaveLength(2);
  });

  it("one Accept applies one fix and keeps the rest", async () => {
    const h = setup();
    await openOn(h);
    const [first] = h.view().popup!.fix.cards;
    h.assist.actions.accept(first!.id, trusted);
    await flush(12);
    expect(h.ta.value).toBe("Keep this. i have a apple. Keep that.");
    expect(h.view().popup!.fix.cards.map((c) => c.original)).toEqual(["a"]);
    expect(h.assist.state.range).toEqual({ start: 11, end: 26 });
  });

  it("Fix → Accept all → Translate → Replace → Undo → Undo (tabs chain; each Undo one step)", async () => {
    const h = setup();
    await openOn(h);
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    h.assist.actions.setTab("translate");
    expect(h.view().popup!.tools.translate.pick).toBe("tibetan"); // English text → Tibetan by default
    h.assist.actions.run("translate", "tibetan", false, trusted);
    await flush();
    expect(sent(h).at(-1)).toEqual({ action: "translate", text: "i have an apple.", target: "tibetan", key: expect.any(String) });
    expect(h.view().popup!.tools.translate.versions).toEqual(["[tibetan] i have an apple."]);
    h.assist.actions.use("translate", trusted);
    await flush(12);
    expect(h.ta.value).toBe("Keep this. [tibetan] i have an apple. Keep that.");
    expect(h.view().popup!.tools.translate.applied).toBe(true);
    // The other tabs were cleared: Fix would run again on the new text.
    expect(h.view().popup!.fix.status).toBe("empty");
    h.assist.actions.undo(trusted);
    await flush(12);
    expect(h.ta.value).toBe("Keep this. i have an apple. Keep that.");
    expect(h.view().popup!.tools.translate.versions).toEqual(["[tibetan] i have an apple."]);
    h.assist.actions.setTab("fix");
    h.assist.actions.undo(trusted);
    await flush(12);
    expect(h.ta.value).toBe(TEXT);
  });

  it("Rewrite, Translate and Humanize grow a selection that cuts a word before sending (§5.1)", async () => {
    const h = setup();
    await openOn(h, { start: 14, end: 22 }); // "as a app"
    h.assist.actions.setTab("humanize");
    h.assist.actions.run("humanize", "natural", false, trusted);
    await flush();
    expect(sent(h).at(-1)).toEqual({ action: "humanize", text: "has a apple", voice: "natural", key: expect.any(String) });
    expect(h.view().popup!.tools.humanize.versions).toEqual(["Human: has a apple"]);
    h.assist.actions.use("humanize", trusted);
    await flush(12);
    expect(h.ta.value).toBe("Keep this. i Human: has a apple. Keep that.");
  });

  it("Rewrite: 3 more asks again with fresh", async () => {
    const h = setup();
    await openOn(h);
    h.assist.actions.setTab("rewrite");
    h.assist.actions.run("rewrite", "formal", false, trusted);
    await flush();
    h.assist.actions.run("rewrite", "formal", true, trusted);
    await flush();
    expect(sent(h).filter((r) => r.action === "rewrite")).toEqual([
      { action: "rewrite", text: "i has a apple.", tone: "formal", fresh: false, key: expect.any(String) },
      { action: "rewrite", text: "i has a apple.", tone: "formal", fresh: true, key: expect.any(String) },
    ]);
  });

  it("a tool that hits a hiccup is asked once more with the same key; a second one says which kind it was", async () => {
    let n = 0;
    const h = setup(premiumWorker({ translate: () => (++n === 1 ? { ok: false, error: { kind: "server", status: 503 } } : { ok: false, error: { kind: "network" } }) }));
    await openOn(h);
    h.assist.actions.setTab("translate");
    h.assist.actions.run("translate", "tibetan", false, trusted);
    await new Promise((r) => setTimeout(r, AI_RETRY_MS + 100));
    await flush();
    const asked = sent(h).filter((r) => r.action === "translate") as { key?: string }[];
    expect(asked).toHaveLength(2);
    expect(asked[1]).toEqual(asked[0]);
    expect(asked[0]!.key).toMatch(IDEMPOTENCY_KEY);
    expect(h.view().popup!.tools.translate.error).toBe("Couldn't reach Yigly. Check your connection and try again.");
  });

  it("switching tabs never re-asks and keeps results", async () => {
    const h = setup();
    await openOn(h);
    h.assist.actions.setTab("rewrite");
    h.assist.actions.run("rewrite", "formal", false, trusted);
    await flush();
    const count = sent(h).length;
    h.assist.actions.setTab("fix");
    h.assist.actions.setTab("rewrite");
    h.assist.actions.setTab("fix");
    await flush();
    expect(sent(h).length).toBe(count);
    expect(h.view().popup!.fix.cards).toHaveLength(2);
    h.assist.actions.setTab("rewrite");
    expect(h.view().popup!.tools.rewrite.versions).toHaveLength(2);
  });
});

describe("the text changes while the popup is open (§5.3)", () => {
  it("an edit inside the range: out of date, nothing applies, Check again runs Fix again", async () => {
    const h = setup();
    await openOn(h);
    h.type(TEXT.replace("apple", "apples"));
    const p = h.view().popup!;
    expect(p.stale).toBe(true);
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    expect(h.ta.value).toBe(TEXT.replace("apple", "apples"));
    h.assist.actions.recheck(trusted);
    await flush();
    expect(sent(h).filter((r) => r.action === "check")).toHaveLength(2);
    expect(sent(h).at(-1)).toEqual({ action: "check", text: TEXT.replace("apple", "apples"), selection: { start: 11, end: 26 }, key: expect.any(String) });
    expect(h.view().popup!.stale).toBe(false);
  });

  it("an edit before the range: the fixes follow and still apply", async () => {
    const h = setup();
    await openOn(h);
    h.type(`Oh. ${TEXT}`);
    expect(h.view().popup!.stale).toBe(false);
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    expect(h.ta.value).toBe("Oh. Keep this. i have an apple. Keep that.");
  });

  it("an answer for a selection the user has left is dropped; the new selection resets the tabs", async () => {
    let release: (v: WorkerResult<unknown>) => void = () => {};
    let first = true;
    const base = premiumWorker();
    const h = setup(async (req) => {
      if (req.action === "check" && first) {
        first = false;
        return new Promise<WorkerResult<unknown>>((r) => (release = r));
      }
      return base(req);
    });
    await openOn(h);
    expect(h.view().popup!.fix.status).toBe("loading");
    // The user selects other text: the popup moves there and Fix runs again.
    await h.select(0, 9);
    expect(h.assist.state.open).toBe(true);
    expect(h.assist.state.range).toEqual({ start: 0, end: 9 });
    await flush();
    expect(h.view().popup!.fix.status).toBe("done");
    expect(h.view().popup!.fix.cards).toEqual([]);
    // The old answer arrives late: dropped.
    release(await base({ action: "check", text: TEXT, selection: SEL }));
    await flush();
    expect(h.view().popup!.fix.cards).toEqual([]);
    expect(h.assist.state.range).toEqual({ start: 0, end: 9 });
  });

  it("Undo refuses when the field no longer holds what Yigly wrote", async () => {
    const h = setup();
    await openOn(h);
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    h.type("Keep this. i have AN apple. Keep that.");
    h.assist.actions.undo(trusted);
    await flush(12);
    expect(h.ta.value).toBe("Keep this. i have AN apple. Keep that.");
    expect(h.view().popup!.canUndo).toBe(false);
  });
});

describe("review findings (regressions)", () => {
  it("BUG-1: a tool run while Fix is loading grows the range; the Fix answer still lands on the server's range and Undo restores the text", async () => {
    let release: (v: WorkerResult<unknown>) => void = () => {};
    const text = "x teh cat";
    const h = setup(async (req) => {
      if (req.action === "check") return new Promise<WorkerResult<unknown>>((r) => (release = r));
      return premiumWorker()(req);
    }, text);
    await openOn(h, { start: 3, end: 5 }); // "eh": cuts the word
    h.assist.actions.setTab("rewrite");
    h.assist.actions.run("rewrite", "formal", false, trusted);
    await flush();
    expect(h.assist.state.range).toEqual({ start: 2, end: 5 }); // the tool grew it to "teh"
    const answer = { original: text, corrections: [{ error_type: "spelling", original: "teh", replacement: "the", start_index: 2, end_index: 5, explanation: "", confidence: 0.9 }], selection: { start: 2, end: 5 } };
    release({ ok: true, data: { answer, requestId: "r" } });
    await flush();
    expect(h.assist.state.range).toEqual({ start: 2, end: 5 });
    h.assist.actions.setTab("fix");
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    expect(h.ta.value).toBe("x the cat");
    h.assist.actions.undo(trusted);
    await flush(12);
    expect(h.ta.value).toBe(text);
  });

  it("BUG-1: an edit before the range while Fix is loading still moves the answer with it", async () => {
    let release: (v: WorkerResult<unknown>) => void = () => {};
    const h = setup(async (req) => {
      if (req.action === "check") return new Promise<WorkerResult<unknown>>((r) => (release = r));
      return premiumWorker()(req);
    });
    await openOn(h);
    h.type(`Oh. ${TEXT}`);
    release(await premiumWorker()({ action: "check", text: TEXT, selection: SEL }));
    await flush();
    expect(h.assist.state.range).toEqual({ start: SEL.start + 4, end: SEL.end + 4 });
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    expect(h.ta.value).toBe("Oh. Keep this. i have an apple. Keep that.");
  });

  it("BUG-2: a press that ends off the field does not block the next keyboard selection", async () => {
    const h = setup();
    h.assist.mouseDownAt({ button: 0 } as MouseEvent);
    h.assist.mouseUp(false); // released while no field was active
    await h.select(SEL.start, SEL.end);
    expect(h.assist.state.button).toEqual(SEL);
  });

  it("BUG-3: signing in from the popup runs Fix", async () => {
    let signedIn = false;
    const h = setup((req) => {
      if (req.action === "assistAccess") return signedIn || !(req as { fetch: boolean }).fetch ? { ok: true, data: { premium: signedIn ? true : null } } : { ok: false, error: { kind: "signed_out" } };
      return premiumWorker()(req);
    });
    await openOn(h);
    expect(h.view().popup!.signedOut).toBe(true);
    signedIn = true;
    h.assist.authChanged(true);
    await flush();
    expect(h.view().popup!.signedOut).toBe(false);
    expect(h.view().popup!.fix.cards).toHaveLength(2);
  });
});

describe("errors (§3.6)", () => {
  it("422 VALIDATION_ERROR: select the text again", async () => {
    const h = setup(premiumWorker({ check: () => ({ ok: false, error: { kind: "bad_request", code: "VALIDATION_ERROR", message: "selection must contain text" } }) }));
    await openOn(h);
    const f = h.view().popup!.fix;
    expect(f.error).toBe("Something went wrong. Select the text again.");
    expect(f.retry).toBe(false);
  });

  it("502 or a network failure: Try again runs it again", async () => {
    let fail = true;
    const base = premiumWorker();
    const h = setup((req) => {
      if (req.action === "check" && fail) {
        fail = false;
        return { ok: false, error: { kind: "server", code: "AI_SERVICE_ERROR" } };
      }
      return base(req);
    });
    await openOn(h);
    expect(h.view().popup!.fix.retry).toBe(true);
    h.assist.actions.retry(trusted);
    await flush();
    expect(h.view().popup!.fix.cards).toHaveLength(2);
  });

  it("plan limits show the server's message and See plans", async () => {
    const h = setup(premiumWorker({ check: () => ({ ok: false, error: { kind: "plan_limit", code: "WORD_LIMIT_REACHED", message: "You have used today's words." } }) }));
    await openOn(h);
    expect(h.view().popup!.fix).toMatchObject({ error: "You have used today's words.", planLimit: true });
  });

  it("Premium's fair-use pause says when AI is back and offers no See plans (web isFairUsePause)", async () => {
    const at = "2026-12-09T18:40:00.000Z";
    const time = new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const h = setup(premiumWorker({ check: () => ({ ok: false, error: { kind: "fair_use", code: "WORD_LIMIT_REACHED", message: "Fair use, in about 2 h.", resetAt: at } }) }));
    await openOn(h);
    expect(h.view().popup!.fix).toMatchObject({ error: `Fair-use limit for AI reached. AI is back at ${time}.`, planLimit: false, retry: false });
  });
});

describe("closing (§1.2 rule 5)", () => {
  it("✕ and Escape close it", async () => {
    const h = setup();
    await openOn(h);
    h.assist.actions.close();
    expect(h.assist.state.open).toBe(false);
    await openOn(h);
    expect(h.assist.escape()).toBe(true);
    expect(h.assist.state.open).toBe(false);
    expect(h.assist.escape()).toBe(false);
  });

  it("a click outside closes it only with the setting on", async () => {
    const off = setup();
    await openOn(off);
    off.assist.pressedOutside(900, 700);
    expect(off.assist.state.open).toBe(true);
    const on = setup(premiumWorker(), TEXT, { closeSelectionPopupOnOutsideClick: true });
    await openOn(on);
    on.assist.pressedOutside(900, 700);
    expect(on.assist.state.open).toBe(false);
  });

  it("the field going away closes it", async () => {
    const h = setup();
    await openOn(h);
    h.assist.fieldGone();
    expect(h.assist.state.open).toBe(false);
  });

  it("Yigly's own writes are flagged so the controller does not take them for typing", async () => {
    const h = setup();
    await openOn(h);
    let seen = false;
    h.ta.addEventListener("input", () => (seen = h.isWriting()));
    h.assist.actions.acceptAll(trusted);
    await flush(12);
    expect(seen).toBe(true);
    expect(h.isWriting()).toBe(false);
  });
});
