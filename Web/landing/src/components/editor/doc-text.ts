// ============================================
// Reading text from the editor and putting results back.
// Rewrite, Humanize and Translate work on the selection, or on the whole document.
// ============================================

import type { Editor, JSONContent } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";

export interface Scope {
  text: string;
  /** Selected range, or null for the whole document. */
  range: { from: number; to: number } | null;
}

/** Is the character just after `pos` (or a block boundary) whitespace? */
function blankAt(editor: Editor, pos: number): boolean {
  return /^\s*$/.test(editor.state.doc.textBetween(pos, pos + 1, "\n\n", "\n"));
}

export function currentScope(editor: Editor): Scope {
  let { from, to } = editor.state.selection;
  const { empty } = editor.state.selection;
  if (!empty) {
    const text = editor.state.doc.textBetween(from, to, "\n\n").trim();
    if (text) {
      // The text sent is trimmed, so the range is too: replacing it keeps the spaces around the selection.
      while (from < to && blankAt(editor, from)) from++;
      while (to > from && blankAt(editor, to - 1)) to--;
      return { text, range: { from, to } };
    }
  }
  return { text: editor.getText({ blockSeparator: "\n\n" }).trim(), range: null };
}

/** Plain text (paragraphs separated by blank lines) as editor paragraphs. */
export function textToContent(text: string): JSONContent[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({
      type: "paragraph",
      content: p.split("\n").flatMap((line, i): JSONContent[] =>
        i === 0 ? [{ type: "text", text: line }] : [{ type: "hardBreak" }, { type: "text", text: line }],
      ),
    }));
}

/**
 * Replace the scope's text with `text`. `after` runs in the same transaction (selection assist uses it
 * to mark the edit and keep the replaced text selected).
 */
export function replaceScope(editor: Editor, scope: Scope, text: string, after?: (tr: Transaction) => void) {
  const content = textToContent(text);
  if (scope.range) {
    // A single paragraph replaces inline, so the surrounding sentence stays one paragraph.
    const inline = content.length === 1 ? content[0].content ?? [] : content;
    editor
      .chain()
      .focus()
      .insertContentAt(scope.range, inline)
      .command(({ tr }) => {
        after?.(tr);
        return true;
      })
      .run();
  } else {
    editor.chain().focus().setContent({ type: "doc", content }, { emitUpdate: true }).run();
  }
}

/** Insert `text` as new paragraphs after the scope (or at the end of the document). */
export function insertAfterScope(editor: Editor, scope: Scope, text: string) {
  const content = textToContent(text);
  if (scope.range) {
    const $to = editor.state.doc.resolve(scope.range.to);
    const after = $to.depth ? $to.after(1) : editor.state.doc.content.size;
    editor.chain().focus().insertContentAt(after, content).run();
  } else {
    editor.chain().focus().insertContentAt(editor.state.doc.content.size, content).run();
  }
}

/** Insert generated text at the cursor (new paragraphs). */
export function insertAtCursor(editor: Editor, text: string) {
  editor.chain().focus().insertContent(textToContent(text)).run();
}
