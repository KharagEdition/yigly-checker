// ============================================
// useReview — checks the document as the user writes.
//
// To keep word usage low:
//   - a paragraph is checked only when it is new or changed, and only once the user has
//     finished a sentence in it or moved to another paragraph;
//   - paragraphs are batched into one request (up to the plan's characters per request);
//   - accepting or dismissing a suggestion never triggers a new check;
//   - results are kept on this device per paragraph text, so reloading the page or
//     reopening a document shows them again without a new check.
// ============================================

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { apiClient, ApiError } from "@/lib/api-client";
import type { Correction, PossibleIssue, ReportedSuggestion } from "@/lib/api-types";
import { languageOf, track } from "@/lib/analytics";
import type { FeedbackTarget } from "@/lib/feedback";
import { countWords } from "@/lib/words";
import type { IssueType, Severity } from "@/lib/writing-scores";
import { highlightKey, type DrawnIssue } from "./highlights";

export interface ReviewIssue extends DrawnIssue {
  type: IssueType;
  severity: Severity;
  original: string;
  suggestion: string;
  explanation: string;
  /** A rule is unsure here: shown as a possible issue, never part of "Accept all". */
  possible?: boolean;
  /** Possible issue: every replacement offered (the first is `suggestion`); empty = advice only. */
  options?: string[];
  /** The check that found it (absent for results restored from this device). */
  check?: Pick<FeedbackTarget, "requestId" | "model" | "provider" | "language">;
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

// ---------- results kept on this device ----------

/** One suggestion, relative to its paragraph. */
interface Stored {
  type: IssueType;
  s: number;
  e: number;
  o: string;
  r: string;
  x: string;
  /** Possible issue (a rule is unsure): its options. */
  alt?: string[];
}

const CACHE_KEY = "yigly.reviewCache.v1";
const CACHE_MAX = 400;

/** Short, stable key for a paragraph's text (cyrb53). */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + text.length.toString(36);
}

function loadCache(): Map<string, Stored[]> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return new Map(raw ? (JSON.parse(raw) as [string, Stored[]][]) : []);
  } catch {
    return new Map();
  }
}

function saveCache(cache: Map<string, Stored[]>) {
  try {
    const entries = [...cache.entries()].slice(-CACHE_MAX);
    localStorage.setItem(CACHE_KEY, JSON.stringify(entries));
  } catch {
    /* storage full or unavailable: results last for this visit */
  }
}

// ---------- document helpers ----------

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

/** Character offset inside a textblock of a document position. */
function offsetAt(block: Block, pos: number): number {
  let acc = 0;
  let result = 0;
  block.node.forEach((child, childOffset) => {
    if (!child.isText) return;
    const start = block.pos + 1 + childOffset;
    if (pos >= start && pos <= start + child.text!.length) result = acc + (pos - start);
    acc += child.text!.length;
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

function toIssue(block: Block, st: Stored, check?: ReviewIssue["check"]): ReviewIssue {
  return {
    check,
    id: `i${++nextId}`,
    from: posAt(block, st.s),
    to: posAt(block, st.e),
    kind: st.type === "word_choice" || st.alt ? "clarity" : "correctness",
    possible: st.alt ? true : undefined,
    options: st.alt,
    type: st.type,
    severity: SEVERITY[st.type] ?? "medium",
    original: st.o,
    suggestion: st.r,
    explanation: st.x,
  };
}

export interface ReviewOptions {
  /** Characters per request for the user's plan; null = no plan cap. */
  maxChars: number | null;
  /** Called with the words a request was charged. */
  onCharged: (words: number) => void;
  /** Called after a run that sent requests (to refresh the quota). */
  onRunFinished: () => void;
  enabled: boolean;
  /** Check by itself while typing (the "Check while I type" preference). Check now always works. */
  auto: boolean;
  /** Message for unexpected failures, in the interface language. */
  failedMessage: string;
}

/** What the user saw for a check, as text for a reviewer: one line per suggestion. */
function describeCorrections(corrections: Correction[]): string {
  const real = corrections.filter((c) => c.original !== c.replacement);
  if (!real.length) return "(no suggestions)";
  return real.map((c) => `${c.error_type}: "${c.original}" → "${c.replacement}"${c.explanation ? ` — ${c.explanation}` : ""}`).join("\n");
}

export function useReview(editor: Editor | null, options: ReviewOptions) {
  const [issues, setIssues] = useState<ReviewIssue[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<ReviewStatus>("idle");
  const [error, setError] = useState<ApiError | null>(null);
  const [tooLong, setTooLong] = useState(0);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  /** The last check that went to the server: what the thumbs under the summary rate. */
  const [lastCheck, setLastCheck] = useState<FeedbackTarget | null>(null);

  const checked = useRef(new Set<string>());
  /** Suggestions the user accepted or dismissed in this document (for a full report on the check). */
  const history = useRef<ReportedSuggestion[]>([]);
  const dismissed = useRef(new Set<string>());
  const cache = useRef<Map<string, Stored[]> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const stopped = useRef(false);
  const lastBlock = useRef<number | null>(null);
  const opts = useRef(options);
  opts.current = options;

  const getCache = () => (cache.current ??= loadCache());

  // Keep issues on the right words while the user types; drop the ones whose text changed.
  useEffect(() => {
    if (!editor) return;
    const onTx = ({ transaction: tr }: { transaction: Transaction }) => {
      if (!tr.docChanged) return;
      if (tr.getMeta(OWN_EDIT) !== undefined) {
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

  // Draw the underlines, and remember each checked paragraph's current suggestions.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(highlightKey, { issues, activeId }).setMeta("addToHistory", false));

    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      if (editor.isDestroyed) return;
      const c = getCache();
      for (const b of blocks(editor.state.doc)) {
        if (!b.text.trim() || !checked.current.has(b.text)) continue;
        const end = b.pos + b.node.nodeSize;
        const mine = issues.filter((i) => i.from > b.pos && i.to < end);
        const key = hash(b.text);
        c.delete(key); // re-insert so recently used paragraphs are kept longest
        c.set(
          key,
          mine.map((i) => ({ type: i.type, s: offsetAt(b, i.from), e: offsetAt(b, i.to), o: i.original, r: i.suggestion, x: i.explanation })),
        );
      }
      saveCache(c);
    }, 500);
  }, [editor, issues, activeId]);

  const run = useCallback(
    async (force: boolean) => {
      if (!editor || running.current || !opts.current.enabled) return;
      if (stopped.current && !force) return;
      const limit = Math.min(opts.current.maxChars ?? ENDPOINT_MAX_CHARS, ENDPOINT_MAX_CHARS);
      const { from: cursor } = editor.state.selection;
      const c = getCache();

      let skippedLong = 0;
      const restored: ReviewIssue[] = [];
      const pending = blocks(editor.state.doc).filter((b) => {
        const text = b.text;
        if (!text.trim() || checked.current.has(text)) return false;
        const saved = c.get(hash(text));
        if (saved) {
          // Checked before (on this device): show the saved suggestions, no request.
          checked.current.add(text);
          for (const st of saved) if (!dismissed.current.has(signature({ type: st.type, original: st.o, suggestion: st.r }))) restored.push(toIssue(b, st));
          return false;
        }
        if (text.length > limit) {
          skippedLong++;
          return false;
        }
        const inBlock = cursor > b.pos && cursor <= b.pos + b.node.nodeSize - 1;
        return force || !inBlock || SENTENCE_END.test(text);
      });
      setTooLong(skippedLong);
      if (restored.length) {
        setIssues((prev) => [...prev, ...restored].sort((a, b) => a.from - b.from));
        setCheckedAt((d) => d ?? new Date());
      }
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
      const sending = batches.slice(0, MAX_REQUESTS_PER_RUN);
      const allText = sending.map((b) => b.join(SEPARATOR)).join(SEPARATOR);
      track("check_requested", { trigger: force ? "button" : "auto", language: languageOf(allText), text_chars: allText.length });
      let sent = 0;
      let shown = 0;
      let language = "";
      const inputs: string[] = [];
      const outputs: string[] = [];
      let last: FeedbackTarget | null = null;
      try {
        for (const batch of sending) {
          const text = batch.join(SEPARATOR);
          const result = await apiClient.checkGrammar({ text, language: "auto" });
          sent++;
          if (!result.fromDevice) opts.current.onCharged(countWords(text).billable);
          language = result.language || language;
          const check = { requestId: result.requestId, model: result.meta?.model, provider: result.meta?.provider, language: result.language };
          shown += applyResult(editor, batch, text, result.corrections, check, result.possibleIssues ?? []);
          batch.forEach((t) => checked.current.add(t));
          inputs.push(text);
          outputs.push(describeCorrections(result.corrections));
          // A run of several requests is rated as one result; the last request's id joins it to the server's record.
          last = { feature: "grammar", ...check, inputText: inputs.join(SEPARATOR), outputText: outputs.join("\n") };
        }
        setCheckedAt(new Date());
        if (shown) track("suggestion_shown", { count: shown, language: language || languageOf(allText) });
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(opts.current.failedMessage, "ERROR", 0);
        setError(err);
        // Out of words or not allowed: stop checking automatically until the user asks.
        if (["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "TEXT_TOO_LONG_FOR_PLAN"].includes(err.code)) {
          stopped.current = true;
        }
      } finally {
        running.current = false;
        setStatus("idle");
        if (last) setLastCheck(last);
        if (sent) opts.current.onRunFinished();
      }
    },
    // applyResult only uses refs and state setters, so it can't go stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor],
  );

  /** Shows a request's suggestions; returns how many it put on screen. */
  function applyResult(ed: Editor, batch: string[], text: string, corrections: Correction[], check: ReviewIssue["check"], possible: PossibleIssue[] = []): number {
    // A possible issue is drawn like a correction whose replacement is its first option (or the text itself
    // when it is advice only); `alt` marks it and carries every option.
    const items: Array<Correction & { alt?: string[] }> = [
      ...corrections,
      ...possible.map((p) => ({ error_type: p.error_type, original: p.original, replacement: p.options[0] ?? p.original, start_index: p.start_index, end_index: p.end_index, explanation: p.explanation, confidence: 0.5, alt: p.options })),
    ];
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
    const c = getCache();

    batch.forEach((paraText, i) => {
      const segStart = starts[i];
      const segEnd = segStart + paraText.length;
      const stored: Stored[] = [];

      for (const corr of items) {
        let s = corr.start_index + lead;
        let e = corr.end_index + lead;
        if (s < segStart || e > segEnd) continue;
        s -= segStart;
        e -= segStart;
        if (paraText.slice(s, e) !== corr.original) {
          const at = corr.original ? paraText.indexOf(corr.original) : -1;
          if (at < 0) continue;
          s = at;
          e = at + corr.original.length;
        }
        if (corr.original === corr.replacement && !corr.alt) continue;
        stored.push({ type: (corr.error_type ?? "grammar") as IssueType, s, e, o: corr.original, r: corr.replacement, x: corr.explanation, ...(corr.alt ? { alt: corr.alt } : {}) });
      }
      c.set(hash(paraText), stored);

      const bi = current.findIndex((b, idx) => !used.has(idx) && b.text === paraText);
      if (bi < 0) return; // edited while we were checking; it will be checked again
      used.add(bi);
      for (const st of stored) {
        if (dismissed.current.has(signature({ type: st.type, original: st.o, suggestion: st.r }))) continue;
        found.push(toIssue(current[bi], st, check));
      }
    });
    saveCache(c);

    const covered = (pos: number) => batch.some((t) => current.find((b) => b.text === t && pos > b.pos && pos < b.pos + b.node.nodeSize));
    setIssues((prev) => [...prev.filter((i) => !covered(i.from)), ...found].sort((a, b) => a.from - b.from));
    return found.length;
  }

  // Schedule checks: after a pause in typing, and soon after leaving a paragraph.
  useEffect(() => {
    if (!editor) return;
    const schedule = (ms: number) => {
      if (!opts.current.auto) return;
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
    (id: string, choice?: string) => {
      const issue = issues.find((i) => i.id === id);
      if (!editor || !issue) return;
      track("suggestion_accepted", { type: issue.type, language: issue.check?.language ?? languageOf(issue.original + issue.suggestion) });
      const { from, to } = issue;
      // A possible issue offers several replacements; `choice` is the one picked.
      const suggestion = choice ?? issue.suggestion;
      editor
        .chain()
        .command(({ tr }) => {
          if (suggestion) tr.insertText(suggestion, from, to);
          else tr.delete(from, to);
          tr.setMeta(OWN_EDIT, from);
          return true;
        })
        .run();
      history.current.push({ original: issue.original, replacement: suggestion, type: issue.type, status: "accepted" });
      setIssues((prev) => prev.filter((i) => i.id !== id));
      setActiveId(null);
    },
    [editor, issues],
  );

  const acceptAll = useCallback(
    (ids: string[]) => {
      if (!editor) return;
      // From the end of the document backwards so earlier positions stay valid.
      // Possible issues are never applied in bulk: the user decides each one.
      const chosen = issues.filter((i) => ids.includes(i.id) && !i.possible).sort((a, b) => b.from - a.from);
      ids = chosen.map((i) => i.id);
      for (const i of chosen) track("suggestion_accepted", { type: i.type, language: i.check?.language ?? languageOf(i.original + i.suggestion), bulk: true });
      editor
        .chain()
        .command(({ tr }) => {
          let lastStart = Infinity;
          for (const i of chosen) {
            if (i.to > lastStart) continue; // overlaps one already applied; skip
            if (i.suggestion) tr.insertText(i.suggestion, i.from, i.to);
            else tr.delete(i.from, i.to);
            lastStart = i.from;
          }
          if (chosen.length) tr.setMeta(OWN_EDIT, chosen[chosen.length - 1].from);
          return true;
        })
        .run();
      // Every paragraph touched is now checked.
      for (const b of blocks(editor.state.doc)) checked.current.add(b.text);
      for (const i of chosen) history.current.push({ original: i.original, replacement: i.suggestion, type: i.type, status: "accepted" });
      setIssues((prev) => prev.filter((i) => !ids.includes(i.id)));
      setActiveId(null);
    },
    [editor, issues],
  );

  const dismiss = useCallback((id: string) => {
    setIssues((prev) => {
      const issue = prev.find((i) => i.id === id);
      if (issue) {
        dismissed.current.add(signature({ type: issue.type, original: issue.original, suggestion: issue.suggestion }));
        track("suggestion_rejected", { type: issue.type, language: issue.check?.language ?? languageOf(issue.original + issue.suggestion) });
        history.current.push({ original: issue.original, replacement: issue.suggestion, type: issue.type, status: "dismissed" });
      }
      return prev.filter((i) => i.id !== id);
    });
    setActiveId(null);
  }, []);

  const checkNow = useCallback(() => {
    stopped.current = false;
    if (timer.current) clearTimeout(timer.current);
    run(true);
  }, [run]);

  /** Forget what is shown (e.g. before opening another document); saved results stay. */
  const reset = useCallback(() => {
    checked.current.clear();
    history.current = [];
    setIssues([]);
    setActiveId(null);
    setError(null);
    setCheckedAt(null);
    setTooLong(0);
    setLastCheck(null);
  }, []);

  /** The paragraph a suggestion is in (sent with "Wrong suggestion?"). */
  const paragraphOf = useCallback(
    (id: string): string => {
      const issue = issues.find((i) => i.id === id);
      if (!editor || !issue) return "";
      return editor.state.doc.resolve(Math.min(issue.from, editor.state.doc.content.size)).parent.textContent;
    },
    [editor, issues],
  );

  /** Every suggestion of this document's checks: still shown (pending), accepted or dismissed. */
  const reportedSuggestions = useCallback(
    (): ReportedSuggestion[] => [
      ...issues.map((i) => ({ original: i.original, replacement: i.suggestion, type: i.type, status: "pending" as const })),
      ...history.current,
    ],
    [issues],
  );

  return { issues, activeId, setActiveId, status, error, tooLong, checkedAt, lastCheck, accept, acceptAll, dismiss, checkNow, reset, paragraphOf, reportedSuggestions };
}
