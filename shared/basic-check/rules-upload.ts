// Rules results upload (owner decision 2026-12-02; docs/analytics/ANALYTICS-PLAN.md §4.2, D2/D4):
// when a signed-in client is ONLINE, it sends the FINAL text it checked with the rules on the device,
// with the rule results, so the server stores it (encrypted, safety.texts) next to the AI results and
// the two can be compared. Offline nothing is stored and nothing is queued for later.
//
// One copy of the logic for the web editor, the extension and the desktop app (webview). Android
// (Kotlin) and iOS (YiglyCore, Swift) implement the same contract natively and pass the same fixture
// (shared/rule-fixtures/rules-upload.json).
//
// ─── Contract: POST /v1/rules/results (Bearer token, like every check) ───────────────────────────────
//   { "platform": "web" | "extension" | "desktop" | "android" | "ios",
//     "appVersion"?: "1.4.0",
//     "items": [ {                                     // 1..RULES_UPLOAD_MAX_ITEMS
//        "text": "<one paragraph, final>",             // 1..5000 chars (trimmed), and the plan's limit
//        "language": "en" | "bo",                       // what the rules read it as
//        "engine": "harper" | "tibetan-rules" | "android-english" | …,   // [a-z0-9_.-]{1,40}
//        "engineVersion"?: "…",                         // [A-Za-z0-9_.+-]{1,40}
//        "fieldId"?: "…",                               // opaque per-field id, [A-Za-z0-9_-]{1,64}; never a URL or a name
//        "trigger": "idle" | "blur" | "ai_check" | "accept" | "close",
//        "fixes": [ {                                   // 0..RULES_UPLOAD_MAX_FIXES
//           "start": 0, "end": 4,                       // UTF-16 offsets into THIS paragraph's text
//           "original": "wnat", "replacement": "want",
//           "ruleId": "CASE-15" | null,                 // Tibetan rule id; "harper" or a Harper lint kind; null if unknown
//           "errorType": "spelling",
//           "kind": "fix" | "flag",                     // fix = sure correction; flag = possible issue (basic flag)
//           "options"?: ["…"] } ] } ] }                 // flags only, 0..10
//   → 202 { success: true, data: { accepted: n, stored: boolean } }   (stored false = storage off on the server)
//
// ─── When to send (the server never wants one row per typing pause) ─────────────────────────────────
// - After every local rules run the client calls `update(fieldId, text, answer)`. Nothing is sent then.
// - The field's text is sent once it SETTLES: RULES_UPLOAD_IDLE_MS without a new `update`, or at once on
//   `settle(fieldId, trigger)`: the field lost focus / the user left it ('blur'), an AI check of the
//   same text started ('ai_check'), the user accepted a fix ('accept') or closed the card ('close').
// - Only paragraphs (split on line breaks) that were not sent before for that field, so a long document
//   edited in one place sends one paragraph, not the whole document again.
// - Not signed in, or offline at the moment of sending: the pending text is DROPPED (never queued).
//   A failed request is dropped too (no retry), so nothing piles up on the device.
// The server additionally keeps only the final version of a draft per source (safety.hold, same-draft.ts)
// and joins a paragraph that an AI check also read into that check's row (rules_enc).

import type { BasicAnswer } from "./basic";

/** Quiet time after the last rules run before the field's text counts as final. */
export const RULES_UPLOAD_IDLE_MS = 12_000;
/** Items per request (the server refuses more). */
export const RULES_UPLOAD_MAX_ITEMS = 20;
/** Fixes per item (the server refuses more; extra fixes are left out). */
export const RULES_UPLOAD_MAX_FIXES = 200;
/** Characters per paragraph (trimmed), the schema's limit; a longer paragraph is not sent. */
export const RULES_UPLOAD_MAX_CHARS = 5000;
/** Paragraphs remembered as sent per field (oldest forgotten first). */
const SENT_PER_FIELD = 500;
/** Fields remembered (oldest forgotten first). */
const MAX_FIELDS = 50;

export type UploadTrigger = "idle" | "blur" | "ai_check" | "accept" | "close";
export type UploadPlatform = "web" | "extension" | "desktop" | "android" | "ios";

export interface UploadFix {
  start: number;
  end: number;
  original: string;
  replacement: string;
  ruleId: string | null;
  errorType: string;
  kind: "fix" | "flag";
  options?: string[];
}

export interface UploadItem {
  text: string;
  language: "en" | "bo";
  engine: string;
  engineVersion?: string;
  fieldId?: string;
  trigger: UploadTrigger;
  fixes: UploadFix[];
}

export interface RulesUploadBatch {
  platform: UploadPlatform;
  appVersion?: string;
  items: UploadItem[];
}

/** A paragraph of the text: [start, end) of the whole text, without its line breaks. */
export interface Paragraph {
  text: string;
  start: number;
  end: number;
}

/** Splits on line breaks; blank paragraphs are left out. Offsets are UTF-16 units into `text`. */
export function paragraphsOf(text: string): Paragraph[] {
  const out: Paragraph[] = [];
  const re = new RegExp(`\r\n|\r|\n|${String.fromCharCode(0x2028)}|${String.fromCharCode(0x2029)}`, "g"); // raw U+2028/9 are not allowed in a regex literal
  let at = 0;
  for (;;) {
    const m = re.exec(text);
    const end = m ? m.index : text.length;
    const slice = text.slice(at, end);
    if (slice.trim()) out.push({ text: slice, start: at, end });
    if (!m) break;
    at = m.index + m[0].length;
  }
  return out;
}

const TIBETAN = /[ༀ-࿿]/g;
const LATIN = /[A-Za-z]/g;

/** What the rules read the paragraph as: Tibetan when it has more Tibetan than Latin letters. */
export function languageOf(text: string): "en" | "bo" {
  const bo = text.match(TIBETAN)?.length ?? 0;
  const en = text.match(LATIN)?.length ?? 0;
  return bo > 0 && bo >= en ? "bo" : "en";
}

/** The answer's fixes and flags as upload fixes, on the whole text's offsets. */
export function fixesFromAnswer(answer: BasicAnswer): UploadFix[] {
  const out: UploadFix[] = [];
  for (const c of answer.corrections ?? []) {
    if (typeof c.start_index !== "number" || typeof c.end_index !== "number") continue;
    out.push({
      start: c.start_index,
      end: c.end_index,
      original: c.original ?? answer.original.slice(c.start_index, c.end_index),
      replacement: c.replacement ?? "",
      ruleId: (c as { rule_id?: string }).rule_id ?? null,
      errorType: c.error_type ?? "grammar",
      kind: "fix",
    });
  }
  for (const p of answer.possibleIssues ?? []) {
    if (typeof p.start_index !== "number" || typeof p.end_index !== "number") continue;
    out.push({
      start: p.start_index,
      end: p.end_index,
      original: p.original ?? answer.original.slice(p.start_index, p.end_index),
      replacement: p.options?.[0] ?? "",
      ruleId: p.rule_id ?? null,
      errorType: p.error_type ?? "grammar",
      kind: "flag",
      options: (p.options ?? []).slice(0, 10),
    });
  }
  return out;
}

/**
 * The fixes inside one paragraph, moved to the paragraph's own offsets. A fix that crosses the
 * paragraph's edge is left out. Sorted by position.
 */
export function fixesInParagraph(fixes: readonly UploadFix[], p: Paragraph): UploadFix[] {
  return fixes
    .filter((f) => f.start >= p.start && f.end <= p.end && f.start <= f.end)
    .map((f) => ({ ...f, start: f.start - p.start, end: f.end - p.start }))
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .slice(0, RULES_UPLOAD_MAX_FIXES);
}

/** The engine that read a paragraph: Tibetan rules or Harper (as the basic check splits them). */
export function defaultEngine(language: "en" | "bo"): string {
  return language === "bo" ? "tibetan-rules" : "harper";
}

export interface RulesUploaderDeps {
  platform: UploadPlatform;
  appVersion?: string;
  engineVersion?: (language: "en" | "bo") => string | undefined;
  /** Sends one batch (POST /v1/rules/results with the user's token). Errors are ignored. */
  send: (batch: RulesUploadBatch) => Promise<unknown>;
  /** At the moment of sending. False → the text is dropped, never queued. */
  isOnline: () => boolean;
  isSignedIn: () => boolean;
  idleMs?: number;
}

interface FieldState {
  text: string;
  fixes: UploadFix[];
  timer: ReturnType<typeof setTimeout> | null;
  sent: Set<string>;
}

/** The items to send for `text` (whole-text fixes), skipping paragraphs in `sent`. Pure. */
export function itemsToSend(
  text: string,
  fixes: readonly UploadFix[],
  sent: ReadonlySet<string>,
  trigger: UploadTrigger,
  fieldId?: string,
  engineVersion?: (language: "en" | "bo") => string | undefined,
): UploadItem[] {
  const items: UploadItem[] = [];
  for (const p of paragraphsOf(text)) {
    if (sent.has(p.text) || p.text.trim().length > RULES_UPLOAD_MAX_CHARS) continue;
    const language = languageOf(p.text);
    const version = engineVersion?.(language);
    items.push({
      text: p.text,
      language,
      engine: defaultEngine(language),
      ...(version ? { engineVersion: version } : {}),
      ...(fieldId ? { fieldId } : {}),
      trigger,
      fixes: fixesInParagraph(fixes, p),
    });
  }
  return items;
}

/**
 * Collects each field's latest rules answer and sends the final text once it settles. See the
 * contract at the top. `fieldId` is the client's own opaque id for a field or document.
 */
export function createRulesUploader(deps: RulesUploaderDeps) {
  const fields = new Map<string, FieldState>();
  const idleMs = deps.idleMs ?? RULES_UPLOAD_IDLE_MS;

  const stateOf = (fieldId: string): FieldState => {
    let s = fields.get(fieldId);
    if (!s) {
      s = { text: "", fixes: [], timer: null, sent: new Set() };
      fields.set(fieldId, s);
      while (fields.size > MAX_FIELDS) {
        const oldest = fields.keys().next().value as string;
        const o = fields.get(oldest)!;
        if (o.timer) clearTimeout(o.timer);
        fields.delete(oldest);
      }
    }
    return s;
  };

  const sendField = async (fieldId: string, trigger: UploadTrigger): Promise<number> => {
    const s = fields.get(fieldId);
    if (!s) return 0;
    if (s.timer) clearTimeout(s.timer);
    s.timer = null;
    const text = s.text;
    const fixes = s.fixes;
    // Taken: whatever happens next, this text is not sent again unless it changes.
    s.text = "";
    s.fixes = [];
    if (!text.trim() || !deps.isSignedIn() || !deps.isOnline()) return 0;
    const items = itemsToSend(text, fixes, s.sent, trigger, fieldId, deps.engineVersion);
    if (!items.length) return 0;
    for (const it of items) {
      s.sent.add(it.text);
      if (s.sent.size > SENT_PER_FIELD) s.sent.delete(s.sent.values().next().value as string);
    }
    for (let i = 0; i < items.length; i += RULES_UPLOAD_MAX_ITEMS) {
      const batch: RulesUploadBatch = {
        platform: deps.platform,
        ...(deps.appVersion ? { appVersion: deps.appVersion } : {}),
        items: items.slice(i, i + RULES_UPLOAD_MAX_ITEMS),
      };
      try {
        await deps.send(batch);
      } catch {
        // Dropped: no retry, no queue.
      }
    }
    return items.length;
  };

  return {
    /** The rules just read `text` in `fieldId` (after every local run). Restarts the idle timer. */
    update(fieldId: string, text: string, answer: BasicAnswer | null): void {
      const s = stateOf(fieldId);
      s.text = text;
      s.fixes = answer && answer.original === text ? fixesFromAnswer(answer) : [];
      if (s.timer) clearTimeout(s.timer);
      s.timer = null;
      if (!text.trim()) return;
      s.timer = setTimeout(() => void sendField(fieldId, "idle"), idleMs);
    },
    /** The text is final now (blur, AI check, accept, close). Resolves to the number of items sent. */
    settle(fieldId: string, trigger: UploadTrigger): Promise<number> {
      return sendField(fieldId, trigger);
    },
    /** Every field with a pending text is final now (the page or the app is closing). */
    settleAll(trigger: UploadTrigger): Promise<number> {
      return Promise.all([...fields.keys()].map((f) => sendField(f, trigger))).then((n) => n.reduce((a, b) => a + b, 0));
    },
    /** Drops a field's pending text and memory (sign-out, field gone). */
    forget(fieldId?: string): void {
      for (const [id, s] of fields) {
        if (fieldId !== undefined && id !== fieldId) continue;
        if (s.timer) clearTimeout(s.timer);
        fields.delete(id);
      }
    },
    /** Tests. */
    _pending(fieldId: string): string {
      return fields.get(fieldId)?.text ?? "";
    },
  };
}

export type RulesUploader = ReturnType<typeof createRulesUploader>;
