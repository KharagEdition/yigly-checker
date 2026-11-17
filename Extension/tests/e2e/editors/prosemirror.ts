// Fixture: a real ProseMirror editor (MIT). Dev-only, bundled by tests/e2e/build.mjs.
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { schema } from "prosemirror-schema-basic";
import { keymap } from "prosemirror-keymap";
import { baseKeymap } from "prosemirror-commands";

const out = document.getElementById("model")!;
const view = new EditorView(document.getElementById("ed")!, {
  state: EditorState.create({ schema, plugins: [keymap(baseKeymap)] }),
  dispatchTransaction(tr) {
    view.updateState(view.state.apply(tr));
    out.textContent = view.state.doc.textBetween(0, view.state.doc.content.size, "\n");
  },
});
