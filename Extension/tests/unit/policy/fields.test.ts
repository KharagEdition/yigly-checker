import { afterEach, describe, expect, it } from "vitest";
import { editableRoot, skipReason } from "../../../src/policy/fields";

afterEach(() => {
  document.body.textContent = "";
});

/** Builds a fixture element: tag, attributes, optional wrapper chain (outermost first). */
function make(tag: string, attrs: Record<string, string> = {}, wrappers: Array<[string, Record<string, string>]> = []): HTMLElement {
  let parent: HTMLElement = document.body;
  for (const [wTag, wAttrs] of wrappers) {
    const w = document.createElement(wTag);
    for (const [k, v] of Object.entries(wAttrs)) w.setAttribute(k, v);
    parent.appendChild(w);
    parent = w;
  }
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.appendChild(el);
  return el;
}

function editable(el: HTMLElement): HTMLElement {
  Object.defineProperty(el, "isContentEditable", { value: true });
  return el;
}

const TALL = 120;

describe("skipReason", () => {
  it("allows an ordinary textarea and contenteditable", () => {
    expect(skipReason(make("textarea"), TALL)).toBeNull();
    expect(skipReason(editable(make("div", { contenteditable: "true" })), TALL)).toBeNull();
  });

  it("never checks single-line inputs of any type", () => {
    for (const type of ["text", "email", "search", "password", "tel"]) {
      expect(skipReason(make("input", { type }), TALL)).toBe("input");
    }
  });

  it("skips secret fields by autocomplete, name and form", () => {
    expect(skipReason(make("textarea", { autocomplete: "cc-number" }), TALL)).toBe("secret");
    expect(skipReason(make("textarea", { autocomplete: "one-time-code" }), TALL)).toBe("secret");
    expect(skipReason(make("textarea", { autocomplete: "new-password" }), TALL)).toBe("secret");
    expect(skipReason(make("textarea", { name: "user_password" }), TALL)).toBe("secret");
    expect(skipReason(make("textarea", { id: "otp" }), TALL)).toBe("secret");
    expect(skipReason(make("textarea", { "aria-label": "CVV" }), TALL)).toBe("secret");
    const form = make("form");
    const pw = document.createElement("input");
    pw.type = "password";
    const note = document.createElement("textarea");
    form.append(pw, note);
    expect(skipReason(note, TALL)).toBe("secret");
  });

  it("does not treat ordinary words as secrets", () => {
    expect(skipReason(make("textarea", { name: "spinach_notes", "aria-label": "Opinion" }), TALL)).toBeNull();
  });

  it("respects site opt-outs", () => {
    expect(skipReason(make("textarea", { "data-yigly": "false" }), TALL)).toBe("opt-out");
    expect(skipReason(make("textarea", {}, [["div", { "data-gramm": "false" }]]), TALL)).toBe("opt-out");
  });

  it("skips code editors, small and read-only fields", () => {
    expect(skipReason(make("textarea", {}, [["div", { class: "cm-editor" }]]), TALL)).toBe("code-editor");
    expect(skipReason(make("textarea", {}, [["div", { class: "monaco-editor" }]]), TALL)).toBe("code-editor");
    expect(skipReason(make("textarea"), 20)).toBe("too-small");
    // A one-line rich composer grows as you type: not skipped for its height.
    expect(skipReason(editable(make("div", { contenteditable: "true" })), 22)).toBeNull();
    expect(skipReason(make("textarea", { readonly: "" }), TALL)).toBe("read-only");
    expect(skipReason(make("textarea", { disabled: "" }), TALL)).toBe("read-only");
  });

  it("skips elements that are not editable", () => {
    expect(skipReason(make("div"), TALL)).toBe("not-editable");
  });
});

describe("editableRoot", () => {
  it("finds the outermost contenteditable host", () => {
    const outer = editable(make("div", { contenteditable: "true" }));
    const inner = editable(document.createElement("p"));
    outer.appendChild(inner);
    expect(editableRoot(inner)).toEqual({ el: outer, kind: "contenteditable" });
    expect(editableRoot(make("textarea"))?.kind).toBe("textarea");
    expect(editableRoot(null)).toBeNull();
  });
});
