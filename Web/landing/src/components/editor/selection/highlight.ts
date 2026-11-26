// ============================================
// Selection assist: the soft highlight on the popup's text. It stays while the popup is open, also
// when focus moves into the popup, and follows the text when the popup moves to what was written.
// ============================================

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/core";

export const selectionHighlightKey = new PluginKey<DecorationSet>("yigly-selection-highlight");

/** Meta set on the popup's own transactions (apply, Undo) so they are not taken for the user's edits. */
export const SELECTION_APPLY = "yigly-selection-apply";

export const SelectionHighlight = Extension.create({
  name: "yiglySelectionHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: selectionHighlightKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const next = tr.getMeta(selectionHighlightKey) as { from: number; to: number } | null | undefined;
            if (next === null) return DecorationSet.empty;
            if (next) {
              const to = Math.min(next.to, tr.doc.content.size);
              if (to <= next.from) return DecorationSet.empty;
              return DecorationSet.create(tr.doc, [Decoration.inline(next.from, to, { class: "yg-sel-hl" })]);
            }
            return set.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return selectionHighlightKey.getState(state);
          },
        },
      }),
    ];
  },
});

/** Show the highlight on [from, to), or remove it (null). Not part of Undo. */
export function setSelectionHighlight(editor: Editor, range: { from: number; to: number } | null) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(selectionHighlightKey, range).setMeta("addToHistory", false));
}
