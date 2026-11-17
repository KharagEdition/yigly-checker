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

/** Puts fixture markup (a constant in this test) into `root` without innerHTML (lint rule, plan §11). */
function fill(root: HTMLElement, markup: string): void {
  const doc = new DOMParser().parseFromString(`<body>${markup}</body>`, "text/html");
  root.append(...Array.from(doc.body.childNodes).map((n) => document.importNode(n, true)));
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

  it("skips Gmail's quoted mail in a reply (EXT-3)", () => {
    const root = editor((r) => {
      fill(r, '<div dir="ltr">Thanks, see you then.</div><br><div class="gmail_quote"><div class="gmail_attr">On Mon, Ann wrote:</div>' +
        '<blockquote class="gmail_quote">Old text from Ann.</blockquote></div>');
    });
    expect(buildTextMap(root).text).toBe("Thanks, see you then.\n\n");
  });

  it("skips a cite blockquote (Apple Mail, Thunderbird) and hidden parts", () => {
    const root = editor((r) => {
      fill(r, '<p>My answer.</p><blockquote type="cite">Quoted.</blockquote><p hidden>gone</p><p style="display:none">gone</p><span aria-hidden="true">deco</span><p>End.</p>');
    });
    expect(buildTextMap(root).text).toBe("My answer.\nEnd.\n");
  });

  it("ends the text where Outlook's quoted message starts (EXT-3)", () => {
    const root = editor((r) => {
      fill(r, '<div>My reply here.</div><div id="appendonsend"></div><hr><div id="divRplyFwdMsg"><b>From:</b> Ann<br><b>Sent:</b> Monday</div>' +
        "<div>Earlier mail body that is not mine.</div>");
    });
    expect(buildTextMap(root).text).toBe("My reply here.\n");
    const forward = editor((r) => {
      fill(r, '<div>FYI.</div><div id="divRplyFwdMsg">From: Bo</div><div>Forwarded body.</div>');
    });
    expect(buildTextMap(forward).text).toBe("FYI.\n");
  });

  it("skips the new Outlook's quoted message container", () => {
    const root = editor((r) => {
      fill(r, '<div>Reply.</div><div id="mail-editor-reference-message-container"><div>Old mail.</div></div>');
    });
    expect(buildTextMap(root).text).toBe("Reply.\n");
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
