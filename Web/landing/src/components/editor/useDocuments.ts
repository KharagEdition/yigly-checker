// ============================================
// useDocuments — the user's documents, saved to their account (shared with the Android app).
//
// - Opens the last document used on this device, or the most recent one.
// - Saves automatically a moment after typing stops: title, plain text (what the apps
//   read) and the formatted version (headings, bold…) as richContent.
// - A new document is only created on the server once it has some text.
// - A copy is also kept on this device, so nothing is lost when offline.
// - The old single draft from before accounts is moved into the account once.
// ============================================

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { getText, getTextSerializersFromSchema } from "@tiptap/core";
import { apiClient } from "@/lib/api-client";
import type { DocumentSummary, SavedDocument } from "@/lib/api-types";
import { textToContent } from "./doc-text";

export type SaveState = "idle" | "saving" | "saved" | "local" | "error" | "tooLarge" | "deleteError";

const CURRENT_KEY = "yigly.currentDocument";
const LOCAL_KEY = "yigly.draft";
const SAVE_DELAY_MS = 1200;
/** Backend limit for the plain text. */
const MAX_CONTENT = 50_000;
const MAX_RICH = 400_000;

interface LocalDraft {
  id: string | null;
  title: string;
  doc: JSONContent;
}

function readLocal(): LocalDraft | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return { id: d.id ?? null, title: d.title ?? "", doc: d.doc };
  } catch {
    return null;
  }
}

function writeLocal(d: LocalDraft) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(d));
    if (d.id) localStorage.setItem(CURRENT_KEY, d.id);
    else localStorage.removeItem(CURRENT_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function plainText(editor: Editor): string {
  return editor.getText({ blockSeparator: "\n\n" }).trim();
}

/**
 * The formatted version if it matches the plain text; otherwise (edited in the app) the plain text.
 * Both sides use the editor's own serializer (editor.getText), the one that wrote `content`: line
 * breaks, lists and quotes give the same text, so a formatted document reopens formatted.
 */
export function contentFor(doc: SavedDocument, editor: Editor): JSONContent | null {
  if (doc.richContent) {
    try {
      const json = JSON.parse(doc.richContent) as JSONContent;
      const probe = editor.schema.nodeFromJSON(json);
      probe.check();
      const text = getText(probe, { blockSeparator: "\n\n", textSerializers: getTextSerializersFromSchema(editor.schema) });
      if (text.trim() === (doc.content ?? "").trim()) return json;
    } catch {
      /* fall back to plain text */
    }
  }
  return null;
}

export function useDocuments(editor: Editor | null, defaultTitle: string, onOpened: () => void) {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [title, setTitleState] = useState(defaultTitle);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [loaded, setLoaded] = useState(false);
  const [listError, setListError] = useState(false);

  const idRef = useRef<string | null>(null);
  const titleRef = useRef(defaultTitle);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  const dirty = useRef(false);
  const opening = useRef(false);
  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;

  const setCurrent = (id: string | null) => {
    idRef.current = id;
    setCurrentId(id);
  };

  const load = useCallback(
    (doc: JSONContent | null, text: string, newTitle: string) => {
      if (!editor) return;
      opening.current = true;
      titleRef.current = newTitle;
      setTitleState(newTitle);
      onOpenedRef.current();
      // emitUpdate so the word count and review see the new text; `opening` keeps it from saving.
      editor.commands.setContent(doc ?? { type: "doc", content: textToContent(text) }, { emitUpdate: true });
      opening.current = false;
      dirty.current = false;
    },
    [editor],
  );

  /** Save now (used before switching documents). */
  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (saving.current) await saving.current;
    if (!editor || !dirty.current) return;
    dirty.current = false;

    const content = plainText(editor);
    const json = editor.getJSON();
    const rich = JSON.stringify(json);
    const docTitle = titleRef.current.trim() || defaultTitle;
    writeLocal({ id: idRef.current, title: docTitle, doc: json });

    if (!idRef.current && !content) {
      setSaveState("idle");
      return;
    }
    if (content.length > MAX_CONTENT || rich.length > MAX_RICH) {
      setSaveState("tooLarge");
      return;
    }

    setSaveState("saving");
    const job = (async () => {
      try {
        const body = { title: docTitle.slice(0, 200), content, richContent: rich };
        if (idRef.current) {
          await apiClient.updateDocument(idRef.current, body);
          const id = idRef.current;
          setDocs((prev) =>
            [{ ...(prev.find((d) => d.id === id) ?? { corrections: 0, id }), title: body.title, content, preview: content.slice(0, 100), lastEdited: Date.now() }, ...prev.filter((d) => d.id !== id)],
          );
        } else {
          const created = await apiClient.createDocument(body);
          setCurrent(created.id);
          writeLocal({ id: created.id, title: docTitle, doc: json });
          setDocs((prev) => [{ ...created, lastEdited: created.lastEdited ?? Date.now() }, ...prev]);
        }
        setSaveState("saved");
      } catch {
        dirty.current = true;
        setSaveState("local");
      }
    })();
    saving.current = job;
    await job;
    saving.current = null;
  }, [editor, defaultTitle]);

  const schedule = useCallback(() => {
    if (opening.current) return;
    dirty.current = true;
    setSaveState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      flush();
    }, SAVE_DELAY_MS);
  }, [flush]);

  // First load: list documents, then open the right one.
  useEffect(() => {
    if (!editor) return;
    let cancelled = false;
    (async () => {
      const local = readLocal();
      let list: DocumentSummary[] = [];
      try {
        list = await apiClient.listDocuments();
        list = [...list].sort((a, b) => (b.lastEdited ?? 0) - (a.lastEdited ?? 0));
      } catch {
        setListError(true);
      }
      if (cancelled) return;
      setDocs(list);

      let wanted: string | null = null;
      try {
        wanted = localStorage.getItem(CURRENT_KEY);
      } catch {
        /* none */
      }

      const localHasText = !!local?.doc && JSON.stringify(local.doc).includes('"text"');
      if (local && localHasText && (!local.id || !list.some((d) => d.id === local.id))) {
        // A draft written before accounts (or offline): open it and save it to the account.
        setCurrent(null);
        load(local.doc, "", local.title || defaultTitle);
        dirty.current = !!plainText(editor);
        if (dirty.current) flush();
      } else {
        const target = list.find((d) => d.id === wanted) ?? list[0];
        if (target) {
          try {
            const full = await apiClient.getDocument(target.id);
            if (cancelled) return;
            setCurrent(full.id);
            load(contentFor(full, editor), full.content ?? "", full.title || defaultTitle);
            setSaveState("saved");
          } catch {
            if (local?.doc) load(local.doc, "", local.title || defaultTitle);
            setSaveState("local");
          }
        } else if (local?.doc) {
          load(local.doc, "", local.title || defaultTitle);
        }
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per editor
  }, [editor]);

  // Save after edits.
  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => schedule();
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
    };
  }, [editor, schedule]);

  // Try to save when the tab is hidden or closed.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && dirty.current) flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  const setTitle = useCallback(
    (t: string) => {
      titleRef.current = t;
      setTitleState(t);
      schedule();
    },
    [schedule],
  );

  const open = useCallback(
    async (id: string) => {
      if (!editor || id === idRef.current) return;
      await flush();
      try {
        const full = await apiClient.getDocument(id);
        setCurrent(full.id);
        load(contentFor(full, editor), full.content ?? "", full.title || defaultTitle);
        writeLocal({ id: full.id, title: full.title, doc: editor.getJSON() });
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    },
    [editor, flush, load, defaultTitle],
  );

  const create = useCallback(async () => {
    if (!editor) return;
    await flush();
    setCurrent(null);
    load({ type: "doc", content: [{ type: "paragraph" }] }, "", defaultTitle);
    writeLocal({ id: null, title: defaultTitle, doc: editor.getJSON() });
    setSaveState("idle");
    editor.commands.focus();
  }, [editor, flush, load, defaultTitle]);

  const remove = useCallback(
    async (id: string) => {
      try {
        await apiClient.deleteDocument(id);
      } catch {
        // Not deleted (offline, server error): say so; the document stays in the list.
        setSaveState("deleteError");
        return;
      }
      setDocs((prev) => prev.filter((d) => d.id !== id));
      if (id === idRef.current) {
        dirty.current = false;
        await create();
      }
    },
    [create],
  );

  return { docs, currentId, title, setTitle, saveState, loaded, listError, open, create, remove };
}
