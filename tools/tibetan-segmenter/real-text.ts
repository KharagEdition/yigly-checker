/**
 * A test set of real Tibetan writing for the word segmenter (step "3a" of the accuracy plan in
 * benchmark/research/segmenter/speed-2026-12-05/RESULTS.md §7).
 *
 * Nanhai is published prose; Yigly users write posts, school work, messages. This module turns real
 * text into a review sheet that one reviewer corrects (only by moving spaces), and scores the segmenter
 * against the corrected sheet.
 *
 *   sentences  → split at shad / ? / ! / new lines, keep 4–60 syllables, mostly Tibetan
 *   privacy    → drop any sentence with an e-mail, a link, an @handle or a long run of digits
 *   sample     → seeded, the same share from every source, at most `perUser` sentences per user
 *   sheet      → id, source, text, words (our cut, a space between words), check_these, note
 *   score      → word-level precision / recall / F1 (same definition as nanhai-eval.ts)
 *
 * Pure functions only; the command line is real-text-sheet.ts. Nothing here reads the network or
 * writes files.
 */
import { segment } from '../../backend/src/utils/tibetan/segmenter';
import { addScore, newScore, normaliseParticles, prf, type Score, type Span, tibetanSpans } from './corpus';

const isLetter = (c: number): boolean => (c >= 0x0f40 && c <= 0x0fbc) || c === 0x0f00;

// ---------------------------------------------------------------- sentences

/** Sentence ends: shad marks (a run of them, with spaces), ? !, and line breaks. */
const END = /[།༎༏༐༑༔?!？！]+[\s།༎༏༐༑༔]*|\n+/g;

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(END)) {
    const end = (m.index as number) + m[0].length;
    const s = text.slice(from, end).trim();
    if (s) out.push(s);
    from = end;
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

/** Number of Tibetan syllables. */
export function syllableCount(s: string): number {
  let n = 0;
  let inSyl = false;
  for (let i = 0; i < s.length; i++) {
    const letter = isLetter(s.charCodeAt(i));
    if (letter && !inSyl) n++;
    inSyl = letter;
  }
  return n;
}

/** Share of Tibetan characters among the characters that are not spaces. */
export function tibetanShare(s: string): number {
  let tib = 0;
  let all = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c <= 0x20 || c === 0xa0) continue;
    all++;
    if (c >= 0x0f00 && c <= 0x0fff) tib++;
  }
  return all ? tib / all : 0;
}

// ---------------------------------------------------------------- privacy

const PRIVACY: Array<[string, RegExp]> = [
  ['email', /[^\s@]+@[^\s@]+\.[^\s@]+/],
  ['link', /(https?:\/\/|www\.|\.(com|org|net|cn|in|io)\b)/i],
  ['handle', /(^|[^\w])@\w/],
  // phone numbers, ID numbers, account numbers: 7+ digits with at most single spaces or dashes between
  ['number', /(?:[0-9༠-༩][\s.-]?){6}[0-9༠-༩]/],
];

/** Why a sentence must not go on a sheet that another person reads, or null when it may. */
export function privacyProblem(s: string): string | null {
  for (const [why, re] of PRIVACY) if (re.test(s)) return why;
  return null;
}

// ---------------------------------------------------------------- sampling

export interface SourceText {
  source: string;
  text: string;
  /** Only to cap how much of the sheet one person's writing fills; never written anywhere. */
  user?: string;
}

export interface SampleOptions {
  perSource: number;
  perUser: number;
  minSyllables: number;
  maxSyllables: number;
  minTibetanShare: number;
  seed: number;
}

export const DEFAULT_SAMPLE: SampleOptions = { perSource: 500, perUser: 20, minSyllables: 4, maxSyllables: 60, minTibetanShare: 0.8, seed: 1 };

export interface Candidate {
  source: string;
  text: string;
}

export interface SampleCounts {
  texts: number;
  sentences: number;
  dropped: Record<string, number>;
  picked: Record<string, number>;
}

/** mulberry32: a small seeded generator, so the same inputs and seed always give the same sheet. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], next: () => number): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
}

/**
 * Sentences for the sheet: filtered, de-duplicated (by text without spaces), the same number from each
 * source (or all it has), at most `perUser` from one user. Counts only, never text, in the result.
 */
export function sampleSentences(texts: Iterable<SourceText>, opts: SampleOptions = DEFAULT_SAMPLE): { picked: Candidate[]; counts: SampleCounts } {
  const counts: SampleCounts = { texts: 0, sentences: 0, dropped: {}, picked: {} };
  const drop = (why: string): void => {
    counts.dropped[why] = (counts.dropped[why] ?? 0) + 1;
  };
  const seen = new Set<string>();
  const bySource = new Map<string, Array<Candidate & { user?: string }>>();
  for (const t of texts) {
    counts.texts++;
    for (const s of splitSentences(t.text)) {
      counts.sentences++;
      const n = syllableCount(s);
      if (n < opts.minSyllables) { drop('too short'); continue; }
      if (n > opts.maxSyllables) { drop('too long'); continue; }
      const why = privacyProblem(s);
      if (why) { drop(`privacy: ${why}`); continue; }
      if (tibetanShare(s) < opts.minTibetanShare) { drop('not mostly Tibetan'); continue; }
      const key = s.replace(/\s+/g, '');
      if (seen.has(key)) { drop('duplicate'); continue; }
      seen.add(key);
      let list = bySource.get(t.source);
      if (!list) bySource.set(t.source, (list = []));
      list.push({ source: t.source, text: s, user: t.user });
    }
  }
  const next = rng(opts.seed);
  const picked: Candidate[] = [];
  for (const source of [...bySource.keys()].sort()) {
    const perUser = new Map<string, number>();
    let k = 0;
    for (const c of shuffle(bySource.get(source) as Array<Candidate & { user?: string }>, next)) {
      if (k >= opts.perSource) break;
      if (c.user !== undefined) {
        const u = perUser.get(c.user) ?? 0;
        if (u >= opts.perUser) { drop('user cap'); continue; }
        perUser.set(c.user, u + 1);
      }
      picked.push({ source: c.source, text: c.text });
      k++;
    }
    counts.picked[source] = k;
  }
  return { picked: shuffle(picked, next), counts };
}

// ---------------------------------------------------------------- the sheet

export interface SheetRow {
  id: string;
  source: string;
  text: string;
  /** The text with a space between words. The reviewer moves, adds or removes spaces only. */
  words: string;
  /** Words the segmenter guessed (not in its dictionary): the places most worth a look. */
  check_these: string;
  note: string;
}

export const SHEET_COLUMNS: Array<keyof SheetRow> = ['id', 'source', 'text', 'words', 'check_these', 'note'];

const WORDISH = new Set(['word', 'particle', 'unknown']);

/** Our cut of one sentence, written the way the reviewer corrects it. */
export function prefill(text: string): { words: string; checkThese: string[] } {
  let words = '';
  let prevWordish = false;
  const check: string[] = [];
  for (const t of segment(text)) {
    const wordish = WORDISH.has(t.kind);
    if (wordish && prevWordish) words += ' ';
    words += t.text;
    prevWordish = wordish;
    if (wordish && !t.known && syllableCount(t.text) > 0) check.push(t.text.replace(/[་༌]+$/, ''));
  }
  return { words, checkThese: check };
}

export function makeSheet(picked: Candidate[]): SheetRow[] {
  return picked.map((c, i) => {
    const p = prefill(c.text);
    return { id: `S${String(i + 1).padStart(4, '0')}`, source: c.source, text: c.text, words: p.words, check_these: p.checkThese.join(' · '), note: '' };
  });
}

// ---------------------------------------------------------------- CSV (RFC 4180, UTF-8 with BOM for Excel)

/**
 * A cell that starts with = + - @ (or a tab / carriage return) runs as a formula in Excel and Sheets
 * (CSV injection), and the sheet holds text that users typed. Such cells get a leading ', which shows
 * the cell as plain text; `readSheet` takes it off again, so the letters stay what the user wrote.
 */
const FORMULA_START = /^[=+\-@\t\r]/;
const neutralise = (v: string): string => (FORMULA_START.test(v) ? `'${v}` : v);
const restore = (v: string): string => (v.startsWith("'") && FORMULA_START.test(v.slice(1)) ? v.slice(1) : v);

const csvCell = (raw: string): string => {
  const v = neutralise(raw);
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};

export function toCsv(rows: SheetRow[]): string {
  const lines = [SHEET_COLUMNS.join(',')];
  for (const r of rows) lines.push(SHEET_COLUMNS.map((c) => csvCell(r[c])).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function parseCsv(raw: string): string[][] {
  const s = raw.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

export function readSheet(raw: string): SheetRow[] {
  const [head, ...body] = parseCsv(raw);
  if (!head) throw new Error('the sheet is empty');
  const col = new Map(head.map((h, i) => [h.trim().toLowerCase(), i]));
  for (const need of ['id', 'text', 'words'] as const) if (!col.has(need)) throw new Error(`the sheet has no "${need}" column`);
  const get = (r: string[], k: keyof SheetRow): string => (col.has(k) ? restore(r[col.get(k) as number] ?? '') : '');
  return body.map((r) => ({ id: get(r, 'id'), source: get(r, 'source'), text: get(r, 'text'), words: get(r, 'words'), check_these: get(r, 'check_these'), note: get(r, 'note') }));
}

// ---------------------------------------------------------------- scoring

/** Fused particles stay on their word (ངའི, ཁོས, ཁོར), whatever the reviewer did with the space. */
const FUSED = new Set(['འི', 'འོ', 'འམ', 'འང', 'ར', 'ས']);

/** Offsets of `text` with all white space removed: map[i] = position of text[i] in the stripped string. */
function stripMap(text: string): { stripped: string; at: number[] } {
  let stripped = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    at.push(stripped.length);
    if (!/\s/.test(text[i])) stripped += text[i];
  }
  at.push(stripped.length);
  return { stripped, at };
}

/** Gold word spans (in the stripped text) from the reviewer's `words`. */
export function goldSpans(words: string): Span[] {
  const chunks = words.split(/\s+/).filter(Boolean);
  const stripped = chunks.join('');
  const out: Span[] = [];
  let pos = 0;
  let prevEndsInLetter = false;
  for (const ch of chunks) {
    const s = pos;
    pos += ch.length;
    if (FUSED.has(ch) && prevEndsInLetter && out.length && out[out.length - 1].e === s) {
      out[out.length - 1].e = pos; // ང འི → ངའི
      prevEndsInLetter = true;
      continue;
    }
    tibetanSpans(stripped, s, pos, out);
    prevEndsInLetter = isLetter(ch.charCodeAt(ch.length - 1));
  }
  return out;
}

/** Our word spans (in the stripped text) for the original sentence. */
export function predictedSpans(text: string): Span[] {
  const { at } = stripMap(text);
  const out: Span[] = [];
  for (const t of segment(text)) {
    if (!WORDISH.has(t.kind)) continue;
    const before = out.length;
    tibetanSpans(text, t.start, t.end, out);
    for (let k = before; k < out.length; k++) out[k] = { s: at[out[k].s], e: at[out[k].e] };
  }
  return out;
}

export interface SheetScore {
  rows: number;
  scored: number;
  skipped: number;
  /** ids of rows whose letters the reviewer changed (only spaces may change) */
  changedLetters: string[];
  all: { p: number; r: number; f1: number; sent: number };
  particlesNormalised: { p: number; r: number; f1: number; sent: number };
  bySource: Record<string, { rows: number; f1: number }>;
}

export interface Disagreement {
  id: string;
  gold: string;
  ours: string;
}

/** Score the segmenter against a corrected sheet. Rows whose note starts with "skip" are left out. */
export function scoreSheet(rows: SheetRow[]): { score: SheetScore; disagreements: Disagreement[] } {
  const all = newScore();
  const norm = newScore();
  const per = new Map<string, Score>();
  const changed: string[] = [];
  const dis: Disagreement[] = [];
  let skipped = 0;
  for (const r of rows) {
    if (/^\s*skip/i.test(r.note)) { skipped++; continue; }
    const { stripped } = stripMap(r.text);
    if (r.words.replace(/\s+/g, '') !== stripped) { changed.push(r.id); continue; }
    const gold = goldSpans(r.words);
    const pred = predictedSpans(r.text);
    addScore(all, gold, pred);
    addScore(norm, normaliseParticles(stripped, gold), normaliseParticles(stripped, pred));
    let s = per.get(r.source);
    if (!s) per.set(r.source, (s = newScore()));
    addScore(s, gold, pred);
    // where the cuts differ: the smallest stretch that starts and ends on a shared boundary
    const gEnds = new Set(gold.map((x) => x.e));
    const pEnds = new Set(pred.map((x) => x.e));
    const gKey = new Set(gold.map((x) => `${x.s}:${x.e}`));
    const pKey = new Set(pred.map((x) => `${x.s}:${x.e}`));
    const gBad = gold.filter((x) => !pKey.has(`${x.s}:${x.e}`));
    const pBad = pred.filter((x) => !gKey.has(`${x.s}:${x.e}`));
    const used = new Set<Span>();
    for (const g of gBad) {
      if (used.has(g)) continue;
      let s0 = g.s;
      let e0 = g.e;
      for (let grow = true; grow; ) {
        grow = false;
        for (const x of [...gBad, ...pBad]) {
          if (x.s < e0 && x.e > s0 && (x.s < s0 || x.e > e0)) { s0 = Math.min(s0, x.s); e0 = Math.max(e0, x.e); grow = true; }
        }
      }
      const show = (list: Span[]): string => list.filter((x) => x.s >= s0 && x.e <= e0).map((x) => stripped.slice(x.s, x.e)).join(' ');
      for (const x of gBad) if (x.s >= s0 && x.e <= e0) used.add(x);
      if (gEnds.has(e0) || pEnds.has(e0)) dis.push({ id: r.id, gold: show(gold), ours: show(pred) });
    }
  }
  const bySource: SheetScore['bySource'] = {};
  for (const [k, s] of [...per.entries()].sort()) bySource[k] = { rows: s.sents, f1: prf(s).f1 };
  return {
    score: { rows: rows.length, scored: all.sents, skipped, changedLetters: changed, all: prf(all), particlesNormalised: prf(norm), bySource },
    disagreements: dis,
  };
}

/** The most frequent disagreements, grouped by the words involved. */
export function topDisagreements(dis: Disagreement[], n = 50): Array<{ gold: string; ours: string; count: number; ids: string[] }> {
  const m = new Map<string, { gold: string; ours: string; count: number; ids: string[] }>();
  for (const d of dis) {
    const k = `${d.gold}\u0000${d.ours}`;
    const e = m.get(k) ?? { gold: d.gold, ours: d.ours, count: 0, ids: [] };
    e.count++;
    if (e.ids.length < 5) e.ids.push(d.id);
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.gold.localeCompare(b.gold)).slice(0, n);
}

