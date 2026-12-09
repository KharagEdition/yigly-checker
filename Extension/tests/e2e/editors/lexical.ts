// Fixture: a real Lexical editor (MIT), plain text. Dev-only, bundled by tests/e2e/build.mjs.
import { createEditor } from "lexical";
import { registerPlainText } from "@lexical/plain-text";
import { createEmptyHistoryState, registerHistory } from "@lexical/history";
import { $getRoot } from "lexical";

const root = document.getElementById("ed")!;
const editor = createEditor({ namespace: "fixture", onError: (e) => console.error(e) });
root.contentEditable = "true";
editor.setRootElement(root);
registerPlainText(editor);
registerHistory(editor, createEmptyHistoryState(), 300);
editor.registerUpdateListener(({ editorState }) => {
  editorState.read(() => {
    document.getElementById("model")!.textContent = $getRoot().getTextContent();
  });
});
