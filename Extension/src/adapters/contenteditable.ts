// Generic contenteditable adapter (plan §5.4). Reading: walk text nodes, build the plain text and
// a map from offset to (node, offset); block boundaries and <br> become "\n". Rectangles:
// Range.getClientRects(). Replacing, first way that works:
//  1. a beforeinput "insertReplacementText" (what the browser's own spellchecker sends): editors
//     with their own model (Lexical, Slate, Draft.js) apply it there;
//  2. execCommand("insertText") (keeps Ctrl+Z; ProseMirror, Quill, CKEditor and plain fields read
//     the DOM change). execCommand fires no beforeinput, so a model editor may undo it: hence 1;
//  3. a synthetic paste.
// Each way is checked after the editor had a frame to react. Never edit the DOM directly.

import { CompositionWatch, settle, toBox, type Box, type EditorAdapter } from "./types";

const BLOCK = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TR|TD|TH|UL)$/;

interface Piece {
  /** Offset of this piece in the plain text. */
  at: number;
  node: Text;
}

export interface TextMap {
  text: string;
  pieces: Piece[];
}

/**
 * Elements whose text is not part of what the user is writing: our own nodes, parts the editor
 * marks read-only, hidden parts, and mail quoted in a reply or forward (audit EXT-3): Gmail's
 * `.gmail_quote`, the `blockquote type="cite"` of Gmail, Apple Mail and Thunderbird, and the quoted
 * message container of the new Outlook.
 */
const SKIP_SELECTOR = [
  "[data-yigly-skip]",
  "[contenteditable='false']",
  "script",
  "style",
  "noscript",
  "template",
  "[hidden]",
  "[aria-hidden='true']",
  ".gmail_quote",
  ".gmail_quote_container",
  "blockquote[type='cite']",
  "#mail-editor-reference-message-container",
].join(", ");

/**
 * Where Outlook (web and desktop HTML) starts the quoted message of a reply or forward: the
 * "From: … Sent: …" header and everything after it in the editor are the earlier mail, not the
 * user's writing, so the text ends there.
 */
const QUOTE_START = "#divRplyFwdMsg, #appendonsend";

/** Hidden by an inline style (computed styles are too slow for every element on every read). */
function hiddenInline(el: HTMLElement): boolean {
  return el.style.display === "none" || el.style.visibility === "hidden";
}

export function buildTextMap(root: HTMLElement, skipSelector = SKIP_SELECTOR): TextMap {
  let text = "";
  const pieces: Piece[] = [];
  let stopped = false;
  const newline = () => {
    if (text.length > 0 && !text.endsWith("\n")) text += "\n";
  };
  const walk = (node: Node) => {
    if (stopped) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node as Text;
      if (t.data.length === 0) return;
      pieces.push({ at: text.length, node: t });
      text += t.data;
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node !== root && node.matches(QUOTE_START)) {
      stopped = true;
      return;
    }
    if (node !== root && (node.matches(skipSelector) || hiddenInline(node))) return;
    if (node.tagName === "BR") {
      text += "\n";
      return;
    }
    const block = node !== root && BLOCK.test(node.tagName);
    if (block) newline();
    for (const child of Array.from(node.childNodes)) walk(child);
    if (block) newline();
  };
  walk(root);
  return { text, pieces };
}

/** (node, offset) for a plain-text offset; offsets inside synthetic newlines snap to the next piece. */
export function locate(map: TextMap, offset: number, preferEnd = false): { node: Text; offset: number } | null {
  const { pieces } = map;
  if (pieces.length === 0) return null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]!;
    const endAt = p.at + p.node.data.length;
    if (offset < p.at) return { node: p.node, offset: 0 };
    if (offset < endAt || (offset === endAt && (preferEnd || i === pieces.length - 1 || pieces[i + 1]!.at > endAt))) {
      return { node: p.node, offset: offset - p.at };
    }
  }
  const last = pieces[pieces.length - 1]!;
  return { node: last.node, offset: last.node.data.length };
}

export function offsetOf(map: TextMap, node: Node, nodeOffset: number): number | null {
  for (const p of map.pieces) if (p.node === node) return p.at + Math.min(nodeOffset, p.node.data.length);
  return null;
}

/**
 * The selection that can see inside this element: a shadow root's own (Chrome) when the editor is
 * in a shadow tree, where the document's selection only reports the shadow host (audit EXT-7).
 */
function selectionOf(el: HTMLElement): Selection | null {
  const root = el.getRootNode();
  const own = (root as { getSelection?: () => Selection | null }).getSelection;
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot && typeof own === "function") return own.call(root);
  return el.ownerDocument.getSelection();
}

export class ContentEditableAdapter implements EditorAdapter {
  private readonly ime: CompositionWatch;

  constructor(
    readonly el: HTMLElement,
    private readonly skipSelector = SKIP_SELECTOR,
  ) {
    this.ime = new CompositionWatch(el);
  }

  private map(): TextMap {
    return buildTextMap(this.el, this.skipSelector);
  }

  getText(): string {
    return this.map().text;
  }

  getSelection(): { start: number; end: number } | null {
    const sel = selectionOf(this.el);
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!this.el.contains(r.startContainer)) return null;
    const map = this.map();
    const start = offsetOf(map, r.startContainer, r.startOffset);
    const end = offsetOf(map, r.endContainer, r.endOffset);
    if (start === null || end === null) return null;
    return { start, end };
  }

  /**
   * The selection's rectangles from Range.getClientRects(), measured per text node: a range across
   * paragraphs would also return the boxes of the block elements it crosses, which are not text.
   */
  getSelectionRects(): Box[] {
    const sel = selectionOf(this.el);
    if (!sel || sel.rangeCount === 0) return [];
    const r = sel.getRangeAt(0);
    if (r.collapsed || !this.el.contains(r.startContainer) || !this.el.contains(r.endContainer)) return [];
    const doc = this.el.ownerDocument;
    const out: Box[] = [];
    for (const { node } of this.map().pieces) {
      if (!r.intersectsNode(node)) continue;
      const part = doc.createRange();
      part.selectNodeContents(node);
      if (node === r.startContainer) part.setStart(node, r.startOffset);
      if (node === r.endContainer) part.setEnd(node, r.endOffset);
      if (part.collapsed) continue;
      for (const x of Array.from(part.getClientRects())) if (x.width > 0 && x.height > 0) out.push(toBox(x));
    }
    return out;
  }

  selectionBackward(): boolean {
    const sel = selectionOf(this.el);
    if (!sel || !sel.anchorNode || !sel.focusNode || sel.isCollapsed) return false;
    if (sel.anchorNode === sel.focusNode) return sel.focusOffset < sel.anchorOffset;
    return (sel.anchorNode.compareDocumentPosition(sel.focusNode) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  }

  box(): Box {
    return toBox(this.el.getBoundingClientRect());
  }

  private range(start: number, end: number, map = this.map()): Range | null {
    if (start < 0 || end > map.text.length || start > end) return null;
    const a = locate(map, start);
    const b = locate(map, end, true);
    if (!a || !b) return null;
    const r = this.el.ownerDocument.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return r;
  }

  rectsFor(start: number, end: number): Box[] {
    return this.rectsForAll([{ start, end }])[0] ?? [];
  }

  rectsForAll(ranges: { start: number; end: number }[]): Box[][] {
    if (ranges.length === 0) return [];
    const map = this.map();
    return ranges.map(({ start, end }) => {
      const r = this.range(start, end, map);
      if (!r) return [];
      return Array.from(r.getClientRects())
        .filter((x) => x.width > 0 && x.height > 0)
        .map(toBox);
    });
  }

  private select(start: number, end: number): Range | null {
    const r = this.range(start, end);
    const sel = selectionOf(this.el);
    if (!r || !sel) return null;
    this.el.focus();
    sel.removeAllRanges();
    sel.addRange(r);
    return r;
  }

  async replace(start: number, end: number, text: string): Promise<boolean> {
    if (this.ime.composing) return false;
    const before = this.getText();
    if (start < 0 || end > before.length || start > end) return false;
    const expected = before.slice(0, start) + text + before.slice(end);
    const doc = this.el.ownerDocument;
    const data = new DataTransfer();
    data.setData("text/plain", text);

    const attempts: Array<(r: Range) => void> = [
      (r) => {
        this.el.dispatchEvent(
          new InputEvent("beforeinput", {
            bubbles: true,
            cancelable: true,
            inputType: "insertReplacementText",
            data: text,
            dataTransfer: data,
            targetRanges: [new StaticRange({ startContainer: r.startContainer, startOffset: r.startOffset, endContainer: r.endContainer, endOffset: r.endOffset })],
          }),
        );
      },
      () => {
        try {
          doc.execCommand("insertText", false, text);
        } catch {
          // Next way.
        }
      },
      () => {
        this.el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
      },
    ];
    for (const attempt of attempts) {
      const r = this.select(start, end);
      if (!r) return false;
      attempt(r);
      await settle(doc.defaultView);
      const now = this.getText();
      if (now === expected) return true;
      // Something changed but not as expected: stop; the caller re-reads the field.
      if (now !== before) return false;
    }
    return false;
  }

  isComposing(): boolean {
    return this.ime.composing;
  }

  dispose(): void {
    this.ime.dispose();
  }
}
