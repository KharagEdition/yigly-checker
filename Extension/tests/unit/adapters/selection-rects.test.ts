// getSelectionRects / selectionBackward (SELECTION-ASSIST.md §4.3): where the selection button goes.
// jsdom has no layout, so the browser's measuring calls are stubbed with a fake line layout
// (10 px per character, 20 px per line) and the test checks what the adapters measure.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContentEditableAdapter } from "../../../src/adapters/contenteditable";
import { TextareaAdapter } from "../../../src/adapters/textarea";

const rect = (left: number, top: number, width: number, height = 20) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const list = (rs: DOMRect[]) => rs as unknown as DOMRectList;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.textContent = "";
});

describe("textarea: measured in the mirror, like the underlines", () => {
  function setup(value: string) {
    const ta = document.createElement("textarea");
    ta.value = value;
    document.body.appendChild(ta);
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "closed" });
    document.body.appendChild(host);
    vi.spyOn(ta, "getBoundingClientRect").mockReturnValue(rect(100, 100, 400, 200));
    // The mirror wraps lines at "\n": a span's rectangles are one per line it covers.
    const measured: string[] = [];
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
      if (this.tagName !== "SPAN") return list([]);
      const text = this.textContent ?? "";
      measured.push(text);
      const before = (this.parentNode?.textContent ?? "").slice(0, (this.previousSibling?.textContent ?? "").length);
      const line0 = before.split("\n").length - 1;
      const col0 = before.length - before.lastIndexOf("\n") - 1;
      return list(text.split("\n").map((part, i) => rect(100 + (i === 0 ? col0 : 0) * 10, 100 + (line0 + i) * 20, part.length * 10)));
    });
    return { ta, adapter: new TextareaAdapter(ta, () => shadow), measured, shadow };
  }

  it("one rectangle per line of the selection, in text order, from a mirror in the shadow root", () => {
    const { ta, adapter, measured, shadow } = setup("first line\nsecond has a apple\nthird");
    ta.setSelectionRange(18, 35);
    const rects = adapter.getSelectionRects();
    expect(measured).toEqual(["has a apple\nthird"]);
    expect(rects).toEqual([
      { left: 170, top: 120, width: 110, height: 20 },
      { left: 100, top: 140, width: 50, height: 20 },
    ]);
    // The copy of the text lives in our shadow root, never in the page's DOM.
    expect(shadow.querySelector("[data-yigly-mirror]")).not.toBeNull();
    expect(document.querySelector("[data-yigly-mirror]")).toBeNull();
  });

  it("nothing for a collapsed selection; lines scrolled out of the textarea are left out", () => {
    const { ta, adapter } = setup(`${"line\n".repeat(30)}end`);
    ta.setSelectionRange(4, 4);
    expect(adapter.getSelectionRects()).toEqual([]);
    ta.setSelectionRange(0, 150);
    const rects = adapter.getSelectionRects();
    expect(rects.length).toBeGreaterThan(0);
    // The textarea is 200 px tall from y = 100: nothing at or below y = 300.
    expect(rects.every((r) => r.top < 300)).toBe(true);
  });

  it("knows a backward selection (the button goes at its start)", () => {
    const { ta, adapter } = setup("one two three");
    ta.setSelectionRange(4, 7, "backward");
    expect(adapter.selectionBackward()).toBe(true);
    ta.setSelectionRange(4, 7, "forward");
    expect(adapter.selectionBackward()).toBe(false);
  });
});

describe("contenteditable: Range.getClientRects per text node", () => {
  function setup() {
    const root = document.createElement("div");
    root.setAttribute("contenteditable", "true");
    const p1 = document.createElement("p");
    p1.textContent = "one two";
    const p2 = document.createElement("p");
    p2.textContent = "three four";
    root.append(p1, p2);
    document.body.appendChild(root);
    const nodes = [p1.firstChild as Text, p2.firstChild as Text];
    // A text node's line: its index; a range's box: 10 px per character. A range that crosses
    // elements would also return the elements' boxes in a browser: the adapter must not ask for that.
    const asked: string[] = [];
    Range.prototype.getClientRects = function (this: Range) {
      asked.push(this.toString());
      if (this.startContainer !== this.endContainer || this.startContainer.nodeType !== Node.TEXT_NODE) return list([rect(0, 0, 999, 999)]);
      const line = nodes.indexOf(this.startContainer as Text);
      return list([rect(this.startOffset * 10, line * 20, (this.endOffset - this.startOffset) * 10)]);
    };
    return { root, nodes, adapter: new ContentEditableAdapter(root), asked };
  }

  function select(anchor: Text, anchorOffset: number, focus: Text, focusOffset: number) {
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset);
  }

  it("a selection across paragraphs: one rectangle per text node, no block boxes", () => {
    const { nodes, adapter, asked } = setup();
    select(nodes[0]!, 4, nodes[1]!, 5);
    expect(adapter.getSelection()).toEqual({ start: 4, end: 13 });
    expect(adapter.getSelectionRects()).toEqual([
      { left: 40, top: 0, width: 30, height: 20 },
      { left: 0, top: 20, width: 50, height: 20 },
    ]);
    expect(asked).toEqual(["two", "three"]);
  });

  it("inside one text node", () => {
    const { nodes, adapter } = setup();
    select(nodes[1]!, 6, nodes[1]!, 10);
    expect(adapter.getSelectionRects()).toEqual([{ left: 60, top: 20, width: 40, height: 20 }]);
  });

  it("nothing when collapsed or when the selection is outside the field", () => {
    const { nodes, adapter } = setup();
    select(nodes[0]!, 2, nodes[0]!, 2);
    expect(adapter.getSelectionRects()).toEqual([]);
    const other = document.createElement("p");
    other.textContent = "elsewhere";
    document.body.appendChild(other);
    select(other.firstChild as Text, 0, other.firstChild as Text, 4);
    expect(adapter.getSelectionRects()).toEqual([]);
  });

  it("knows a backward selection, in one node and across nodes", () => {
    const { nodes, adapter } = setup();
    select(nodes[0]!, 7, nodes[0]!, 4);
    expect(adapter.selectionBackward()).toBe(true);
    select(nodes[1]!, 3, nodes[0]!, 1);
    expect(adapter.selectionBackward()).toBe(true);
    select(nodes[0]!, 1, nodes[1]!, 3);
    expect(adapter.selectionBackward()).toBe(false);
  });
});
