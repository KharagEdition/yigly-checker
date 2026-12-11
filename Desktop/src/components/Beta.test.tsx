// "Beta" marks Rewrite, Humanize and Translate (still being improved); checking (Review, Fix) never.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PopupView, View } from "../lib/types";
import { LocaleProvider } from "../lib/i18n";
import css from "../styles.css?raw";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

const { CardWindow } = await import("../windows/CardWindow");
const { SelectionPopup } = await import("../windows/SelectionPopup");
const { BETA_TABS, isBeta } = await import("./Beta");

const cardView = (): View => ({
  session: {
    text: "I has a apple",
    status: "ready",
    honorific: null,
    error: null,
    errorCode: null,
    planLimit: false,
    checkedText: "I has a apple",
    checkedPart: "I has a apple",
    undoText: null,
    redoText: null,
    requestId: "req-1",
    model: null,
    provider: null,
    fallback: false,
  },
  cards: [{ id: 0, type: "grammar", original: "has", replacement: "have", explanation: "Agreement", word: { before: "has", after: "have", start: 2, end: 5 }, options: null }],
  pill: "found",
  count: 1,
  app: { id: "notepad.exe", title: "Untitled - Notepad" },
  signedIn: true,
  cardOpen: true,
  docked: null,
  focusIssue: null,
  autoCheck: false,
});

const popupView = (overrides: Partial<PopupView> = {}): PopupView => ({
  open: true,
  generation: 1,
  tab: "fix",
  upgrade: false,
  premium: true,
  stale: false,
  busy: false,
  note: null,
  fix: { state: "ready", value: { cards: [], sure: 0 } },
  rewrite: { state: "empty" },
  translate: { state: "empty" },
  humanize: { state: "empty" },
  undo: null,
  selected: "has a apple",
  closeOnOutsideClick: false,
  ...overrides,
});

const badges = () => document.querySelectorAll(".beta-pill").length;

beforeEach(() => invoke.mockReset().mockResolvedValue(undefined));
afterEach(cleanup);

describe("Beta labels", () => {
  it("are the AI tools only, not checking", () => {
    expect([...BETA_TABS].sort()).toEqual(["humanize", "rewrite", "translate"]);
    expect(isBeta("review")).toBe(false);
    expect(isBeta("fix")).toBe(false);
  });

  it("card: Review has no badge; Rewrite, Humanize and Translate do, and are read as '…, beta'", () => {
    render(<CardWindow view={cardView()} />);
    expect(screen.getByRole("tab", { name: "Review" })).toBeTruthy();
    expect(badges()).toBe(0);
    for (const name of ["Rewrite", "Humanize", "Translate"]) {
      fireEvent.click(screen.getByRole("tab", { name: `${name}, beta` }));
      expect(screen.getByText("Beta", { selector: ".beta-pill" })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("tab", { name: "Review" }));
    expect(badges()).toBe(0);
  });

  it("Translate says how many languages, and that it is beta", () => {
    render(<CardWindow view={cardView()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Translate, beta" }));
    expect(screen.getByText("95 languages · Beta")).toBeTruthy();
  });

  it("selection popup: Fix has no badge; the tool tabs do", () => {
    const { rerender } = render(<SelectionPopup view={popupView()} />);
    expect(screen.getByRole("tab", { name: "Fix" })).toBeTruthy();
    expect(badges()).toBe(0);
    for (const tab of ["rewrite", "translate", "humanize"] as const) {
      rerender(<SelectionPopup view={popupView({ tab })} />);
      expect(badges()).toBe(1);
    }
    expect(screen.getByRole("tab", { name: "Humanize, beta" })).toBeTruthy();
  });

  it("is in Tibetan in a Tibetan UI", () => {
    render(
      <LocaleProvider locale="bo">
        <SelectionPopup view={popupView({ tab: "translate" })} />
      </LocaleProvider>,
    );
    expect(screen.getByText("ཚོད་ལྟའི་པར་གཞི།", { selector: ".beta-pill" })).toBeTruthy();
    expect(screen.getByText("སྐད་ཡིག་ ༩༥ · ཚོད་ལྟའི་པར་གཞི།")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "ཡིག་སྒྱུར། ཚོད་ལྟའི་པར་གཞི།" })).toBeTruthy();
  });

  it("uses the app's own colours (no new ones)", () => {
    const at = css.indexOf(".beta-pill {");
    const rule = css.slice(at, css.indexOf("}", at));
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}|rgb/i);
    expect(rule).toMatch(/var\(--muted\)/);
  });
});
