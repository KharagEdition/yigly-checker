import { afterEach, describe, expect, it } from "vitest";
import { buildTextMap, locate, offsetOf } from "../../../src/adapters/contenteditable";

afterEach(() => {
  document.body.textContent = "";
});

function editor(build: (root: HTMLElement) => void): HTMLElement {
  const root = document.createElement("div");
  root.setAttribute("contenteditable", "true");
  build(root);
  document.body.appendChild(root);
  return root;
}

function p(text: string): HTMLParagraphElement {
  const el = document.createElement("p");
  el.textContent = text;
  return el;
}

describe("buildTextMap", () => {
  it("joins paragraphs with one newline and keeps offsets for each text node", () => {
    const root = editor((r) => r.append(p("Hello wrld."), p("Second line")));
    const map = buildTextMap(root);
    expect(map.text).toBe("Hello wrld.\nSecond line\n");
    expect(map.pieces.map((x) => x.at)).toEqual([0, 12]);
  });

  it("treats <br> as a newline and inline elements as the same line", () => {
    const root = editor((r) => {
      const b = document.createElement("b");
      b.textContent = "bold";
      r.append("a ", b, document.createElement("br"), "next");
    });
    expect(buildTextMap(root).text).toBe("a bold\nnext");
  });

  it("skips quoted or non-editable parts", () => {
    const root = editor((r) => {
      const quote = p("quoted old mail");
      quote.setAttribute("data-yigly-skip", "");
      const fixed = document.createElement("span");
      fixed.setAttribute("contenteditable", "false");
      fixed.textContent = "@mention";
      r.append(p("mine"), quote, fixed);
    });
    expect(buildTextMap(root).text).toBe("mine\n");
  });

  it("keeps Tibetan and astral text unchanged (offsets are UTF-16 units)", () => {
    const root = editor((r) => r.append(p("བཀྲ་ཤིས་"), p("𝐀b")));
    const map = buildTextMap(root);
    expect(map.text).toBe("བཀྲ་ཤིས་\n𝐀b\n");
    expect(map.pieces[1]!.at).toBe("བཀྲ་ཤིས་\n".length);
  });
});

describe("locate and offsetOf", () => {
  it("round-trip offsets across paragraphs", () => {
    const root = editor((r) => r.append(p("Hello"), p("world")));
    const map = buildTextMap(root);
    const world = map.pieces[1]!.node;
    expect(locate(map, 6)).toEqual({ node: world, offset: 0 });
    expect(locate(map, 8)).toEqual({ node: world, offset: 2 });
    expect(offsetOf(map, world, 2)).toBe(8);
    expect(locate(map, 5, true)).toEqual({ node: map.pieces[0]!.node, offset: 5 });
  });

  it("returns null for an empty editor", () => {
    const root = editor(() => {});
    expect(locate(buildTextMap(root), 0)).toBeNull();
  });
});
