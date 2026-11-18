import { renderHook, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listDocuments: vi.fn(),
  getDocument: vi.fn(),
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  deleteDocument: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({ apiClient: api }));

import { useDocuments } from "./useDocuments";

const draft = (uid: string | undefined, id: string | null, text: string) =>
  JSON.stringify({ ...(uid ? { uid } : {}), id, title: "Draft", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } });

let editor: Editor;
beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach((f) => f.mockReset());
  api.createDocument.mockResolvedValue({ id: "new-1", title: "Draft", lastEdited: 1 });
  editor = new Editor({ extensions: [StarterKit] });
});
afterEach(() => editor.destroy());

const mount = (uid: string | null) => renderHook(() => useDocuments(editor, "Untitled", () => undefined, uid));

describe("WEB-1: the draft on this device belongs to one account", () => {
  it("never opens or saves another account's draft", async () => {
    localStorage.setItem("yigly.draft", draft("user-a", null, "A's private text"));
    api.listDocuments.mockResolvedValue([]);
    const { result } = mount("user-b");

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(editor.getText()).toBe("");
    expect(api.createDocument).not.toHaveBeenCalled();
  });

  it("ignores a draft saved before drafts recorded their owner", async () => {
    localStorage.setItem("yigly.draft", draft(undefined, null, "whose text?"));
    api.listDocuments.mockResolvedValue([]);
    const { result } = mount("user-b");

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(editor.getText()).toBe("");
    expect(api.createDocument).not.toHaveBeenCalled();
  });

  it("still saves the user's own offline draft to their account", async () => {
    localStorage.setItem("yigly.draft", draft("user-b", null, "my offline text"));
    api.listDocuments.mockResolvedValue([]);
    const { result } = mount("user-b");

    await waitFor(() => expect(api.createDocument).toHaveBeenCalledTimes(1));
    expect(api.createDocument.mock.calls[0][0].content).toBe("my offline text");
    await waitFor(() => expect(result.current.loaded).toBe(true));
  });

  it("tags the saved local copy with the owner", async () => {
    api.listDocuments.mockResolvedValue([]);
    const { result } = mount("user-b");
    await waitFor(() => expect(result.current.loaded).toBe(true));

    editor.commands.setContent("<p>new words</p>", { emitUpdate: true });
    await result.current.flush();

    expect(JSON.parse(localStorage.getItem("yigly.draft")!).uid).toBe("user-b");
  });
});

describe("WEB-7: a failed document list must not copy the draft into a new document", () => {
  it("opens the draft under its own id and creates nothing", async () => {
    localStorage.setItem("yigly.draft", draft("user-b", "doc-1", "already saved text"));
    api.listDocuments.mockRejectedValue(new Error("offline"));
    const { result } = mount("user-b");

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(editor.getText()).toBe("already saved text");
    expect(result.current.currentId).toBe("doc-1");
    expect(result.current.listError).toBe(true);
    expect(api.createDocument).not.toHaveBeenCalled();
  });
});
