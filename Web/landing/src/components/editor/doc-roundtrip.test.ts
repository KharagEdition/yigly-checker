import { renderHook, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ listDocuments: vi.fn(), getDocument: vi.fn(), createDocument: vi.fn(), updateDocument: vi.fn(), deleteDocument: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiClient: api, ApiError: class extends Error {} }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), markPaywallTrigger: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ auth: {}, getFirebaseAuth: () => ({}), getGoogleProvider: vi.fn() }));

import { contentFor, plainText, useDocuments } from "./useDocuments";
import { currentScope, replaceScope } from "./doc-text";
import { ENDPOINT_MAX_CHARS } from "./common";

let editor: Editor;
beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach((f) => f.mockReset());
  editor = new Editor({ extensions: [StarterKit] });
});
afterEach(() => editor.destroy());

/** What the website saves: plain text and the formatted JSON. */
const saved = () => ({ id: "d", title: "t", content: plainText(editor), richContent: JSON.stringify(editor.getJSON()) });

describe("WEB-2: a formatted document reopens formatted", () => {
  const cases: Record<string, string> = {
    "line break": "<p>one<br>two</p>",
    list: "<ul><li><p>apples</p></li><li><p>pears</p></li></ul><p>after</p>",
    "ordered list": "<ol><li><p>first</p></li><li><p>second</p></li></ol>",
    quote: "<blockquote><p>quoted</p><p>more</p></blockquote><p>after</p>",
    heading: "<h2>Title</h2><p>body <strong>bold</strong></p>",
  };
  for (const [name, html] of Object.entries(cases)) {
    it(name, () => {
      editor.commands.setContent(html);
      expect(contentFor(saved() as never, editor)).toEqual(editor.getJSON());
    });
  }

  it("falls back to plain text when the text was changed elsewhere (Android)", () => {
    editor.commands.setContent("<p>old</p>");
    expect(contentFor({ ...saved(), content: "new text" } as never, editor)).toBeNull();
  });
});

describe("document delete errors", () => {
  it("a failed delete keeps the document and says so instead of throwing", async () => {
    api.listDocuments.mockResolvedValue([{ id: "d1", title: "Doc", lastEdited: 1 }]);
    api.getDocument.mockResolvedValue({ id: "d1", title: "Doc", content: "hi" });
    api.deleteDocument.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useDocuments(editor, "Untitled", () => undefined, "u1"));
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await result.current.remove("d1");

    await waitFor(() => expect(result.current.saveState).toBe("deleteError"));
    expect(result.current.docs.map((d) => d.id)).toEqual(["d1"]);
  });
});

describe("replacing a selection keeps the spaces around it", () => {
  it("selected ' big ' replaced by 'small' stays separated", () => {
    editor.commands.setContent("<p>hello big world</p>");
    // " big " = positions 6..11 (paragraph starts at 1).
    editor.commands.setTextSelection({ from: 6, to: 11 });
    const scope = currentScope(editor);
    expect(scope.text).toBe("big");
    replaceScope(editor, scope, "small");
    expect(editor.getText()).toBe("hello small world");
  });
});

describe("Rewrite and Translate limit", () => {
  it("matches the server's 3,000 characters", () => {
    expect(ENDPOINT_MAX_CHARS).toBe(3000);
  });
});
