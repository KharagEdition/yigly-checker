// The content script's side of the rules upload (bg/rules-upload.ts): an opaque field id on the basic
// check and the AI check, and a rulesSettle message when the field's text is final.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkerRequest } from "../../../src/bg/wire";
import { FIELD_ID } from "../../../src/bg/wire";
import { BASIC_DEBOUNCE_MS, Controller } from "../../../src/content/controller";
import { DEBOUNCE_MS } from "../../../src/core/session";
import { DEFAULT_SETTINGS } from "../../../src/settings";
import type { Ask } from "../../../src/ui/ask";

const TEXT = "Tenzin has a apple today.";

function box(el: HTMLElement) {
  el.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 100, width: 400, height: 100, toJSON: () => ({}) });
}

function setup(autoCheck = false, extra: { incognito?: boolean } = {}) {
  const ta = document.createElement("textarea");
  box(ta);
  ta.name = "comment-body";
  ta.value = TEXT;
  document.body.appendChild(ta);
  const asks: WorkerRequest[] = [];
  const ask = (async (req: WorkerRequest) => {
    asks.push(req);
    if (req.action === "basic") return { ok: true, data: { original: req.text, corrections: [] } };
    if (req.action === "check") return { ok: true, data: { answer: { corrections: [] }, requestId: "r" } };
    return { ok: true, data: null };
  }) as Ask;
  const settings = { ...DEFAULT_SETTINGS, autoCheck, basicCheck: true };
  const c = new Controller({ ask, openPlans: () => {}, settings: () => settings, rulesUpload: () => !extra.incognito });
  ta.focus();
  c.start();
  const of = <A extends WorkerRequest["action"]>(action: A) => asks.filter((r): r is Extract<WorkerRequest, { action: A }> => r.action === action);
  return { ta, c, of, settings };
}

describe("the controller's rules upload messages", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("names the field with an opaque id on the basic check (never the URL or the field's name)", async () => {
    const { of } = setup();
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    const fieldId = of("basic")[0]?.fieldId ?? "";
    expect(fieldId).toMatch(FIELD_ID);
    expect(fieldId).not.toContain("comment");
    expect(fieldId).not.toContain(location.host || "localhost");
  });

  it("paused: the field's pending text is forgotten, not sent", async () => {
    const { c, of, settings } = setup();
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    const fieldId = of("basic")[0]?.fieldId;
    settings.paused = true;
    c.settingsChanged();
    await vi.advanceTimersByTimeAsync(10);
    expect(of("rulesForget")).toEqual([{ action: "rulesForget", fieldId }]);
    expect(of("rulesSettle")).toHaveLength(0);
  });

  it("incognito: no field id is ever sent, and nothing settles", async () => {
    const { of } = setup(true, { incognito: true });
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(of("basic")).toHaveLength(1);
    expect(of("basic")[0]?.fieldId).toBeUndefined();
    for (const check of of("check")) expect(check.fieldId).toBeUndefined();
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    await vi.advanceTimersByTimeAsync(10);
    expect(of("rulesSettle")).toHaveLength(0);
  });

  it("settles the field on blur, once", async () => {
    const { of } = setup();
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    await vi.advanceTimersByTimeAsync(10);
    expect(of("rulesSettle")).toEqual([{ action: "rulesSettle", fieldId: of("basic")[0]?.fieldId, trigger: "blur" }]);
    // Focus back and away again without a new basic run: nothing is pending, nothing is sent.
    (document.querySelector("textarea") as HTMLTextAreaElement).focus();
    button.focus();
    await vi.advanceTimersByTimeAsync(10);
    expect(of("rulesSettle")).toHaveLength(1);
  });

  it("settles the old field when another field takes focus", async () => {
    const { of } = setup();
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    const other = document.createElement("textarea");
    box(other);
    document.body.appendChild(other);
    other.focus();
    await vi.advanceTimersByTimeAsync(10);
    expect(of("rulesSettle")).toEqual([{ action: "rulesSettle", fieldId: of("basic")[0]?.fieldId, trigger: "blur" }]);
  });

  it("settles when the tab is hidden", async () => {
    const { of } = setup();
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    const vis = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    vis.mockRestore();
    expect(of("rulesSettle").map((r) => r.trigger)).toEqual(["blur"]);
  });

  it("sends nothing on blur when the basic check never ran in the field", async () => {
    const { of } = setup();
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus(); // before the basic check's debounce
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    expect(of("rulesSettle")).toHaveLength(0);
  });

  it("the AI check carries the field id (the worker settles 'ai_check'), so a later blur sends nothing", async () => {
    const { of } = setup(true);
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    expect(of("basic")).toHaveLength(1);
    const fieldId = of("basic")[0]?.fieldId;
    // The auto-check runs on the field's text.
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(of("check")).toHaveLength(1);
    expect(of("check")[0]?.fieldId).toBe(fieldId);
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    await vi.advanceTimersByTimeAsync(10);
    expect(of("rulesSettle")).toHaveLength(0);
  });
});
