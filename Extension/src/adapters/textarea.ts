// <textarea> adapter (plan §5.4). Reading: .value. Rectangles: a hidden mirror element with the
// same font, padding, width, wrapping and scroll, measured with a Range. Replacing: select the
// range and execCommand("insertText") (keeps Ctrl+Z); fallback setRangeText + native setter +
// input event, which React-controlled fields need.

import { CompositionWatch, settle, toBox, type Box, type EditorAdapter } from "./types";

const COPIED = [
  "boxSizing", "width", "height",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "fontStyle", "fontVariant", "fontWeight", "fontStretch", "fontSize", "fontSizeAdjust", "lineHeight", "fontFamily",
  "fontFeatureSettings", "fontKerning", "fontVariantLigatures",
  "textAlign", "textTransform", "textIndent", "textRendering", "letterSpacing", "wordSpacing", "tabSize",
  "direction", "writingMode", "whiteSpace", "wordBreak", "overflowWrap", "hyphens",
] as const;

export class TextareaAdapter implements EditorAdapter {
  private mirror: HTMLDivElement | null = null;
  private readonly ime: CompositionWatch;

  /**
   * `mirrorParent`: where the hidden measuring copy goes. The content script passes its closed
   * shadow root, so the page never sees a copy of the field's text in its own DOM (audit EXT-19).
   */
  constructor(
    readonly el: HTMLTextAreaElement,
    private readonly mirrorParent?: () => ParentNode,
  ) {
    this.ime = new CompositionWatch(el);
  }

  getText(): string {
    return this.el.value;
  }

  getSelection(): { start: number; end: number } | null {
    const { selectionStart: s, selectionEnd: e } = this.el;
    return s === null || e === null ? null : { start: s, end: e };
  }

  /** The selection measured in the mirror, as the underlines are. */
  getSelectionRects(): Box[] {
    const sel = this.getSelection();
    if (!sel || sel.end <= sel.start) return [];
    return this.rectsFor(sel.start, sel.end);
  }

  selectionBackward(): boolean {
    return this.el.selectionDirection === "backward";
  }

  box(): Box {
    return toBox(this.el.getBoundingClientRect());
  }

  private ensureMirror(): HTMLDivElement {
    const doc = this.el.ownerDocument;
    if (!this.mirror) {
      this.mirror = doc.createElement("div");
      this.mirror.setAttribute("aria-hidden", "true");
      this.mirror.dataset.yiglyMirror = "";
      (this.mirrorParent?.() ?? doc.documentElement).appendChild(this.mirror);
    }
    const cs = doc.defaultView!.getComputedStyle(this.el);
    const m = this.mirror.style;
    for (const p of COPIED) m[p] = cs[p];
    m.position = "fixed";
    m.visibility = "hidden";
    m.pointerEvents = "none";
    m.overflow = "hidden";
    m.whiteSpace = "pre-wrap";
    m.overflowWrap = cs.overflowWrap === "normal" ? "break-word" : cs.overflowWrap;
    m.zIndex = "-1";
    // Sit exactly on the textarea. Its scrollbar is not copied, so size the mirror to the textarea's
    // client area plus borders: lines then wrap at the same width.
    const r = this.el.getBoundingClientRect();
    m.boxSizing = "border-box";
    m.left = `${r.left}px`;
    m.top = `${r.top}px`;
    m.width = `${this.el.clientWidth + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth)}px`;
    m.height = `${this.el.clientHeight + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)}px`;
    return this.mirror;
  }

  rectsFor(start: number, end: number): Box[] {
    return this.rectsForAll([{ start, end }])[0] ?? [];
  }

  /** All ranges in one mirror: one copy of the text, one layout, one span per range. */
  rectsForAll(ranges: { start: number; end: number }[]): Box[][] {
    const text = this.el.value;
    const out: Box[][] = ranges.map(() => []);
    const order = ranges
      .map((r, i) => ({ ...r, i }))
      .filter((r) => r.start >= 0 && r.end <= text.length && r.start < r.end)
      .sort((x, y) => x.start - y.start || x.end - y.end);
    if (order.length === 0) return out;
    const mirror = this.ensureMirror();
    const doc = mirror.ownerDocument;
    mirror.textContent = "";
    const spans: { i: number; span: HTMLSpanElement }[] = [];
    let at = 0;
    for (const r of order) {
      if (r.start < at) continue; // overlaps the previous range (anchor never makes such fixes)
      mirror.append(doc.createTextNode(text.slice(at, r.start)));
      const span = doc.createElement("span");
      span.textContent = text.slice(r.start, r.end);
      mirror.append(span);
      spans.push({ i: r.i, span });
      at = r.end;
    }
    // A trailing character keeps a final newline from collapsing.
    mirror.append(doc.createTextNode(`${text.slice(at)}\u200b`));
    mirror.scrollTop = this.el.scrollTop;
    mirror.scrollLeft = this.el.scrollLeft;
    // The mirror sits on the textarea with the same scroll, so its rectangles are the textarea's.
    const field = this.el.getBoundingClientRect();
    for (const { i, span } of spans) {
      const boxes: Box[] = [];
      for (const r of Array.from(span.getClientRects())) {
        // Scrolled out of the textarea's own view: not drawn.
        if (r.bottom <= field.top || r.top >= field.bottom || r.width === 0) continue;
        boxes.push(toBox(r));
      }
      out[i] = boxes;
    }
    return out;
  }

  async replace(start: number, end: number, text: string): Promise<boolean> {
    if (this.ime.composing) return false;
    const before = this.el.value;
    if (start < 0 || end > before.length || start > end) return false;
    const expected = before.slice(0, start) + text + before.slice(end);
    this.el.focus();
    this.el.setSelectionRange(start, end);
    let done = false;
    try {
      done = this.el.ownerDocument.execCommand("insertText", false, text);
    } catch {
      done = false;
    }
    if ((!done || this.el.value !== expected) && this.el.value === before) {
      // Fallback for fields where execCommand does nothing. The native setter keeps React's value
      // tracker honest so its onChange fires.
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      if (setter) setter.call(this.el, expected);
      else this.el.value = expected;
      this.el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: text }));
    }
    if (this.el.value !== expected) return false;
    this.el.setSelectionRange(start + text.length, start + text.length);
    await settle(this.el.ownerDocument.defaultView);
    return this.el.value === expected;
  }

  isComposing(): boolean {
    return this.ime.composing;
  }

  dispose(): void {
    this.mirror?.remove();
    this.mirror = null;
    this.ime.dispose();
  }
}
