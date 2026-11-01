// ============================================
// useReview — checks the document as the user writes.
//
// To keep word usage low, a paragraph is checked only when it is new or changed, and only
// once the user has finished a sentence in it or moved to another paragraph. Paragraphs are
// batched into one request (up to the plan's characters per request). Accepting or dismissing
// a suggestion never triggers a new check.
// ============================================

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { apiClient, ApiError } from "@/lib/api-client";
import type { Correction } from "@/lib/api-types";
import { countWords } from "@/lib/words";
import type { IssueType, Severity } from "@/lib/writing-scores";
import { highlightKey, type DrawnIssue } from "./highlights";

export interface ReviewIssue extends DrawnIssue {
  type: IssueType;
  severity: Severity;
  original: string;
  suggestion: string;
  explanation: string;
}

export type ReviewStatus = "idle" | "waiting" | "checking";

/** Meta set on our own edits (accepting a suggestion) so they are not re-checked. */
export const OWN_EDIT = "yigly-own-edit";

/** The grammar endpoint's own maximum. */
const ENDPOINT_MAX_CHARS = 5000;
const SEPARATOR = "\n\n";
const PAUSE_MS = 1500;
const LEAVE_MS = 300;
const MAX_REQUESTS_PER_RUN = 3;
const SENTENCE_END = /[.!?…།༎"'”’)\]]\s*$/;

interface Block {
  text: string;
  pos: number;
  node: PMNode;
}

function blocks(doc: PMNode): Block[] {
  const out: Block[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      out.push({ text: node.textContent, pos, node });
      return false;
    }
    return true;
  });
  return out;
}

/** Document position of a character offset inside a textblock. */
function posAt(block: Block, offset: number): number {
  let acc = 0;
  let result = block.pos + 1 + block.node.content.size;
  let found = false;
  block.node.forEach((child, childOffset) => {
    if (found || !child.isText) return;
    const len = child.text!.length;
    if (offset <= acc + len) {
      result = block.pos + 1 + childOffset + (offset - acc);
      found = true;
    }
    acc += len;
  });
  return result;
}

const SEVERITY: Record<IssueType, Severity> = {
  spelling: "medium",
  grammar: "medium",
  honorific: "medium",
  punctuation: "low",
  word_choice: "low",
};

function signature(c: { type: string; original: string; suggestion: string }): string {
  return `${c.type}|${c.original}|${c.suggestion}`;
}

let nextId = 0;

export interface ReviewOptions {
  /** Characters per request for the user's plan; null = no plan cap. */
  maxChars: number | null;
  /** Called with the words a request was charged. */
  onCharged: (words: number) => void;
  /** Called after a run that sent requests (to refresh the quota). */
  onRunFinished: () => void;
  enabled: boolean;
}

export function useReview(editor: Editor | null, options: ReviewOptions) {
  const [issues, setIssues] = useState<ReviewIssue[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<ReviewStatus>("idle");
  const [error, setError] = useState<ApiError | null>(null);
  const [tooLong, setTooLong] = useState(0);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const checked = useRef(new Set<string>());
  const dismissed = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const stopped = useRef(false);
  const lastBlock = useRef<number | null>(null);
  const opts = useRef(options);
  opts.current = options;

  // Keep issues on the right words while the user types; drop the ones whose text changed.
  useEffect(() => {
    if (!editor) return;
    const onTx = ({ transaction: tr }: { transaction: Transaction }) => {
      if (!tr.docChanged) return;
      if (tr.getMeta(OWN_EDIT)) {
        const $pos = tr.doc.resolve(Math.min(tr.getMeta(OWN_EDIT) as number, tr.doc.content.size));
        checked.current.add($pos.parent.textContent);
      }
      setIssues((prev) =>
        prev
          .map((i) => ({ ...i, from: tr.mapping.map(i.from, -1), to: tr.mapping.map(i.to, 1) }))
          .filter((i) => i.to >= i.from && tr.doc.textBetween(i.from, i.to, "\n") === i.original),
      );
    };
    editor.on("transaction", onTx);
    return () => {
      editor.off("transaction", onTx);
    };
  }, [editor]);

  // Draw the underlines.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const tr = editor.state.tr.setMeta(highlightKey, { issues, activeId }).setMeta("addToHistory", false);
    editor.view.dispatch(tr);
  }, [editor, issues, activeId]);

  const run = useCallback(
    async (force: boolean) => {
      if (!editor || running.current || !opts.current.enabled) return;
      if (stopped.current && !force) return;
      const limit = Math.min(opts.current.maxChars ?? ENDPOINT_MAX_CHARS, ENDPOINT_MAX_CHARS);
      const { from: cursor } = editor.state.selection;

      let skippedLong = 0;
      const pending = blocks(editor.state.doc).filter((b) => {
        const text = b.text;
        if (!text.trim() || checked.current.has(text)) return false;
        if (text.length > limit) {
          skippedLong++;
          return false;
        }
        const inBlock = cursor > b.pos && cursor <= b.pos + b.node.nodeSize - 1;
        return force || !inBlock || SENTENCE_END.test(text);
      });
      setTooLong(skippedLong);
      if (!pending.length) {
        setStatus("idle");
        return;
      }

      // Batch paragraphs into requests under the limit.
      const batches: string[][] = [];
      for (const b of pending) {
        const last = batches[batches.length - 1];
        const size = last ? last.join(SEPARATOR).length + SEPARATOR.length + b.text.length : Infinity;
        if (last && size <= limit) last.push(b.text);
        else batches.push([b.text]);
      }

      running.current = true;
      setStatus("checking");
      setError(null);
      let sent = 0;
      try {
        for (const batch of batches.slice(0, MAX_REQUESTS_PER_RUN)) {
          const text = batch.join(SEPARATOR);
          const result = await apiClient.checkGrammar({ text, language: "auto" });
          sent++;
          opts.current.onCharged(countWords(text).billable);
          applyResult(editor, batch, text, result.corrections);
          batch.forEach((t) => checked.current.add(t));
        }
        setCheckedAt(new Date());
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError("The check failed. Please try again.", "ERROR", 0);
        setError(err);
        // Out of words or not allowed: stop checking automatically until the user asks.
        if (["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "TEXT_TOO_LONG_FOR_PLAN"].includes(err.code)) {
          stopped.current = true;
        }
      } finally {
        running.current = false;
        setStatus("idle");
        if (sent) opts.current.onRunFinished();
      }
    },
    [editor],
  );

  function applyResult(ed: Editor, batch: string[], text: string, corrections: Correction[]) {
    // The API trims the text; its offsets are relative to the trimmed text.
    const lead = text.length - text.trimStart().length;
    const starts: number[] = [];
    let acc = 0;
    for (const t of batch) {
      starts.push(acc);
      acc += t.length + SEPARATOR.length;
    }

    const current = blocks(ed.state.doc);
    const used = new Set<number>();
    const found: ReviewIssue[] = [];

    batch.forEach((paraText, i) => {
      const block = current.find((b, bi) => !used.has(bi) && b.text === paraText);
      if (!block) return; // edited while we were checking; it will be checked again
      used.add(current.indexOf(block));
      const segStart = starts[i];
      const segEnd = segStart + paraText.length;

      for (const c of corrections) {
        let s = c.start_index + lead;
        let e = c.end_index + lead;
        if (s < segStart || e > segEnd) continue;
        s -= segStart;
        e -= segStart;
        if (paraText.slice(s, e) !== c.original) {
          const at = c.original ? paraText.indexOf(c.original) : -1;
          if (at < 0) continue;
          s = at;
          e = at + c.original.length;
        }
        const type = (c.error_type ?? "grammar") as IssueType;
        const issue = { type, original: c.original, suggestion: c.replacement };
        if (c.original === c.replacement || dismissed.current.has(signature(issue))) continue;
        found.push({
          id: `i${++nextId}`,
          from: posAt(block, s),
          to: posAt(block, e),
          kind: type === "word_choice" ? "clarity" : "correctness",
          type,
          severity: SEVERITY[type] ?? "medium",
          original: c.original,
          suggestion: c.replacement,
          explanation: c.explanation,
        });
      }
    });

    const covered = (pos: number) => batch.some((t) => current.find((b) => b.text === t && pos > b.pos && pos < b.pos + b.node.nodeSize));
    setIssues((prev) => [...prev.filter((i) => !covered(i.from)), ...found].sort((a, b) => a.from - b.from));
  }

  // Schedule checks: after a pause in typing, and soon after leaving a paragraph.
  useEffect(() => {
    if (!editor) return;
    const schedule = (ms: number) => {
      if (timer.current) clearTimeout(timer.current);
      setStatus((s) => (s === "checking" ? s : "waiting"));
      timer.current = setTimeout(() => run(false), ms);
    };
    const onUpdate = () => schedule(PAUSE_MS);
    const onSelection = () => {
      const $from = editor.state.selection.$from;
      const blockStart = $from.depth ? $from.before($from.depth) : 0;
      if (lastBlock.current !== null && lastBlock.current !== blockStart) schedule(LEAVE_MS);
      lastBlock.current = blockStart;
    };
    editor.on("update", onUpdate);
    editor.on("selectionUpdate", onSelection);
    schedule(PAUSE_MS);
    return () => {
      editor.off("update", onUpdate);
      editor.off("selectionUpdate", onSelection);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [editor, run]);

  const accept = useCallback(
    (id: string) => {
      const issue = issues.find((i) => i.id === id);
      if (!editor || !issue) return;
      const { from, to, suggestion } = issue;
      editor
        .chain()
        .command(({ tr }) => {
          if (suggestion) tr.insertText(suggestion, from, to);
          else tr.delete(from, to);
          tr.setMeta(OWN_EDIT, from);
          return true;
        })
        .run();
      setIssues((prev) => prev.filter((i) => i.id !== id));
      setActiveId(null);
    },
    [editor, issues],
  );

  const acceptAll = useCallback(
    (ids: string[]) => {
      if (!editor) return;
      // From the end of the document backwards so earlier positions stay valid.
      const chosen = issues.filter((i) => ids.includes(i.id)).sort((a, b) => b.from - a.from);
      editor
        .chain()
        .command(({ tr }) => {
          let lastEnd = Infinity;
          for (const i of chosen) {
            if (i.to > lastEnd) continue; // overlaps a later one; skip
            if (i.suggestion) tr.insertText(i.suggestion, i.from, i.to);
            else tr.delete(i.from, i.to);
            lastEnd = i.from;
          }
          if (chosen.length) tr.setMeta(OWN_EDIT, chosen[chosen.length - 1].from);
          return true;
        })
        .run();
      // Every paragraph touched is now checked.
      for (const b of blocks(editor.state.doc)) checked.current.add(b.text);
      setIssues((prev) => prev.filter((i) => !ids.includes(i.id)));
      setActiveId(null);
    },
    [editor, issues],
  );

  const dismiss = useCallback((id: string) => {
    setIssues((prev) => {
      const issue = prev.find((i) => i.id === id);
      if (issue) dismissed.current.add(signature({ type: issue.type, original: issue.original, suggestion: issue.suggestion }));
      return prev.filter((i) => i.id !== id);
    });
    setActiveId(null);
  }, []);

  const checkNow = useCallback(() => {
    stopped.current = false;
    if (timer.current) clearTimeout(timer.current);
    run(true);
  }, [run]);

  /** Forget everything checked (e.g. after loading another document). */
  const reset = useCallback(() => {
    checked.current.clear();
    setIssues([]);
    setActiveId(null);
    setError(null);
  }, []);

  return { issues, activeId, setActiveId, status, error, tooLong, checkedAt, accept, acceptAll, dismiss, checkNow, reset };
}
