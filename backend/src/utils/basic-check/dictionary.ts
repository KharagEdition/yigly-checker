// The personal dictionary ("Add to dictionary"): which words a user may add, where they occur in a
// text, and which suggestions touch them. Plan: docs/engineering/PERSONAL-DICTIONARY-PLAN.md.
//
// One copy for every check: the backend's AI check and quick check use it directly, and the clients
// (extension, web, desktop webview, Android QuickJS bundle) import it through shared/basic-check. It
// lives here because the backend's build only sees ./backend. Pure string logic with no imports, so
// a bundler can take it anywhere. The desktop (Rust) and iOS (Swift) ports must pass
// shared/rule-fixtures/dictionary.json, which is the contract.
//
// Offsets are UTF-16 units (JavaScript string indexes), like every other offset in the API.

/**
 * Words one account's dictionary may hold, by plan (owner decision 2026-12-02). The keys are the plan
 * names of backend/src/domain/plans.ts. The server sends the user's own limit with the list
 * (`limit`); clients use that, never a number of their own.
 */
export const DICTIONARY_WORDS_BY_PLAN = { free: 100, starter: 5_000, premium: 50_000 } as const;

export const DICTIONARY_LIMITS = {
  /** The most words any plan allows (Premium): a device's copy of a list is never longer than this. */
  maxWords: DICTIONARY_WORDS_BY_PLAN.premium,
  /** A device's limit before the server has said the plan's (and when signed out): Free's. */
  defaultMaxWords: DICTIONARY_WORDS_BY_PLAN.free,
  /** An English (Latin-script) word, in UTF-16 units. */
  maxLatinLength: 40,
  /** A Tibetan entry: syllables, and UTF-16 units. */
  maxTibetanSyllables: 8,
  maxTibetanLength: 64,
  /** Dictionary words sent with one check (only those that occur in its text). */
  maxWordsPerCheck: 200,
  /** Adds, and removes, in one sync call. */
  maxOpsPerSync: 100,
} as const;

export type WordScript = 'latin' | 'tibetan';

/** Why a word cannot be added. Clients show their own text for each. */
export type WordProblem =
  | 'empty'
  | 'too_long'
  | 'has_space'
  | 'mixed_script'
  | 'unsupported_character'
  | 'no_letter'
  | 'too_many_syllables';

export type WordCheck = { ok: true; word: string; script: WordScript } | { ok: false; problem: WordProblem };

/** Where an entry occurs: [start, end) of the word itself (a possessive or joined particle after it is not in the span). */
export interface WordMatch {
  word: string;
  start: number;
  end: number;
}

const TSHEG = '་';
const TSHEG_NB = '༌';
const isTibetanChar = (ch: string): boolean => ch >= 'ༀ' && ch <= '࿿';
/** Tibetan characters that are punctuation, not part of a syllable: tsheg, shad and the marks around them. */
const isTibetanPunct = (ch: string): boolean => (ch >= '༁' && ch <= '༔') || (ch >= '༺' && ch <= '༽');
/** Tibetan syllables that join the last syllable of a word: ལྷ་ས + ར = ལྷ་སར. */
const JOINED_PARTICLES = ['ར', 'ས', 'འི', 'འམ', 'འང', 'འོ'];

const LATIN_WORD = /^[\p{Script=Latin}\p{N}](?:[\p{Script=Latin}\p{M}\p{N}'’.-]*[\p{Script=Latin}\p{M}\p{N}])?$/u;
const HAS_LETTER = /\p{L}/u;

/** NFC, trimmed, and for Tibetan: the non-breaking tsheg as a tsheg, no tsheg or shad at the end. */
export function normalizeWord(raw: string): string {
  let w = raw.normalize('NFC').trim();
  if ([...w].some(isTibetanChar)) {
    w = w.split(TSHEG_NB).join(TSHEG);
    // charAt, not w[i]: the clients compile this with noUncheckedIndexedAccess (w[i] is string | undefined there).
    while (w && isTibetanPunct(w.charAt(w.length - 1))) w = w.slice(0, -1).trimEnd();
  }
  return w;
}

/** Whether `raw` can be a dictionary entry, and its normal form. */
export function validateWord(raw: string): WordCheck {
  const word = normalizeWord(raw);
  if (!word) return { ok: false, problem: 'empty' };
  if (/\s/.test(word)) return { ok: false, problem: 'has_space' };
  const chars = [...word];
  const tibetan = chars.filter(isTibetanChar).length;
  if (tibetan > 0 && tibetan < chars.length) return { ok: false, problem: 'mixed_script' };
  if (tibetan > 0) {
    if (word.length > DICTIONARY_LIMITS.maxTibetanLength) return { ok: false, problem: 'too_long' };
    const syllables = word.split(TSHEG);
    // No empty syllable (two tshegs, a leading tsheg), and no shad or other mark inside.
    if (syllables.some((s) => !s || [...s].some(isTibetanPunct))) return { ok: false, problem: 'unsupported_character' };
    if (syllables.length > DICTIONARY_LIMITS.maxTibetanSyllables) return { ok: false, problem: 'too_many_syllables' };
    return { ok: true, word, script: 'tibetan' };
  }
  if (word.length > DICTIONARY_LIMITS.maxLatinLength) return { ok: false, problem: 'too_long' };
  if (!LATIN_WORD.test(word)) return { ok: false, problem: 'unsupported_character' };
  if (!HAS_LETTER.test(word)) return { ok: false, problem: 'no_letter' };
  return { ok: true, word, script: 'latin' };
}

/**
 * The entry a card's span would add: the span as written, with an English possessive ('s, ’s) taken
 * off. Null when it is not one valid entry (two words, a whole sentence).
 */
export function wordFromSpan(span: string): string | null {
  const trimmed = span.trim();
  const bare = /^(.+?)['’]s$/u.exec(trimmed)?.[1];
  for (const candidate of bare ? [bare, trimmed] : [trimmed]) {
    const check = validateWord(candidate);
    if (check.ok) return check.word;
  }
  return null;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

/** An all-lowercase entry matches any case; one with a capital matches as written, or in capitals. */
const isCaseFree = (word: string): boolean => word === word.toLowerCase();

/** Lowercase, one apostrophe: for the cheap "could it be here at all" test. */
const fold = (s: string): string => s.toLowerCase().replace(/’/g, "'");

function findLatin(text: string, folded: string, word: string, out: WordMatch[]): void {
  const caseFree = isCaseFree(word);
  // Cheap test first: most entries are not in most texts.
  if (!folded.includes(fold(word))) return;
  // ' and ’ are the same letter here.
  const body = escapeRegExp(word).replace(/['’]/g, "['’]");
  const spellings = caseFree ? [body] : [...new Set([body, escapeRegExp(word.toUpperCase()).replace(/['’]/g, "['’]")])];
  const seen = new Set<number>();
  for (const spelling of spellings) {
    const re = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${spelling}(?![\\p{L}\\p{M}\\p{N}])`, caseFree ? 'giu' : 'gu');
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (!seen.has(m.index)) out.push({ word, start: m.index, end: m.index + m[0].length });
      seen.add(m.index);
    }
  }
}

/** A Tibetan syllable cannot go on across this position: start or end of text, punctuation, space, another script. */
const tibetanEdge = (ch: string | undefined): boolean => ch === undefined || !isTibetanChar(ch) || isTibetanPunct(ch) || /\s/.test(ch);

function findTibetan(text: string, word: string, out: WordMatch[]): void {
  // The non-breaking tsheg is a tsheg here; both are one UTF-16 unit, so offsets do not move.
  const hay = text.includes(TSHEG_NB) ? text.split(TSHEG_NB).join(TSHEG) : text;
  for (let at = hay.indexOf(word); at !== -1; at = hay.indexOf(word, at + 1)) {
    const end = at + word.length;
    if (!tibetanEdge(hay[at - 1])) continue;
    const joined = JOINED_PARTICLES.find((p) => hay.startsWith(p, end) && tibetanEdge(hay[end + p.length]));
    if (tibetanEdge(hay[end]) || joined) out.push({ word, start: at, end });
  }
}

/** Every place an entry of `words` occurs in `text`, in text order. Invalid entries are ignored. */
export function findWords(text: string, words: readonly string[]): WordMatch[] {
  const out: WordMatch[] = [];
  let folded: string | null = null;
  for (const raw of new Set(words)) {
    const check = validateWord(raw);
    if (!check.ok) continue;
    if (check.script === 'tibetan') findTibetan(text, check.word, out);
    else findLatin(text, (folded ??= fold(text)), check.word, out);
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** The entries that occur in `text`, in order of first occurrence, at most `max`: what a client sends with a check. */
export function wordsInText(text: string, words: readonly string[], max: number = DICTIONARY_LIMITS.maxWordsPerCheck): string[] {
  const out: string[] = [];
  for (const m of findWords(text, words)) {
    if (out.length >= max) break;
    if (!out.includes(m.word)) out.push(m.word);
  }
  return out;
}

/** A suggestion on the user's text: replace [start_index, end_index) with `replacement`. */
export interface SpanEdit {
  start_index?: number;
  end_index?: number;
  replacement?: string;
}

const validSpan = (text: string, e: SpanEdit): e is SpanEdit & { start_index: number; end_index: number } =>
  Number.isInteger(e.start_index) && Number.isInteger(e.end_index) && e.start_index! >= 0 && e.start_index! <= e.end_index! && e.end_index! <= text.length;

/**
 * Whether replacing [start, end) of `text` with `replacement` changes or removes a dictionary word:
 * the span overlaps an occurrence and, after the edit, the text has fewer occurrences of that entry.
 * So "Samye → same" touches `Samye`, a rewrite of the sentence that keeps `Samye` does not, and a fix
 * of the joined particle (ལྷ་སར → ལྷ་སའི) does not touch `ལྷ་ས`.
 */
export function touchesWord(text: string, start: number, end: number, replacement: string, matches: readonly WordMatch[]): boolean {
  // Touching the edge counts too: an insertion right after "Samye" can make "Samyes". The count below
  // tells a change of the word from an edit next to it.
  const hit = matches.filter((m) => start <= m.end && m.start <= end);
  if (!hit.length) return false;
  const after = text.slice(0, start) + replacement + text.slice(end);
  return [...new Set(hit.map((m) => m.word))].some((w) => findWords(after, [w]).length < findWords(text, [w]).length);
}

export interface FilterableAnswer<C extends SpanEdit & { group_id?: string }, P extends SpanEdit & { options?: string[] }> {
  corrections: C[];
  possibleIssues?: P[];
}

/**
 * The answer without the suggestions that touch a dictionary word (offsets in `text`). A correction
 * that touches one drops its whole group (a group is accepted together). A possible issue on a word
 * stays only when every option keeps the word; an advice-only one (no options) on a word goes.
 * Suggestions with no valid span are kept: this filter never hides what it cannot place.
 */
export function filterAnswer<C extends SpanEdit & { group_id?: string }, P extends SpanEdit & { options?: string[] }, A extends FilterableAnswer<C, P>>(
  text: string,
  answer: A,
  words: readonly string[],
): A {
  const matches = findWords(text, words);
  if (!matches.length) return answer;
  const touches = (e: SpanEdit, replacement: string): boolean => validSpan(text, e) && touchesWord(text, e.start_index, e.end_index, replacement, matches);
  const droppedGroups = new Set<string>();
  const dropped = new Set<C>();
  for (const c of answer.corrections) {
    if (!touches(c, c.replacement ?? '')) continue;
    dropped.add(c);
    if (c.group_id) droppedGroups.add(c.group_id);
  }
  const corrections = answer.corrections.filter((c) => !dropped.has(c) && !(c.group_id && droppedGroups.has(c.group_id)));
  const out: A = { ...answer, corrections };
  if (answer.possibleIssues) {
    out.possibleIssues = answer.possibleIssues.filter((p) => {
      if (!validSpan(text, p)) return true;
      const overlaps = matches.some((m) => p.start_index! < m.end && m.start < p.end_index!);
      if (!overlaps) return true;
      const options = p.options ?? [];
      return options.length > 0 && options.every((o) => !touches(p, o));
    });
  }
  return out;
}

export type ListRejection = WordProblem | 'list_full';

/**
 * A list after removing `remove` and adding `add` (in that order), as set operations: adding a word
 * that is there or removing one that is not does nothing. Words that cannot be added are returned
 * with the reason; the list never grows past `max` (the account's limit: the server's `limit`, or
 * DICTIONARY_LIMITS.defaultMaxWords before it is known).
 */
export function applyListOps(
  words: readonly string[],
  ops: { add?: readonly string[]; remove?: readonly string[] },
  max: number,
): { words: string[]; rejected: { word: string; problem: ListRejection }[] } {
  const removing = new Set((ops.remove ?? []).map(normalizeWord));
  const out = words.filter((w) => !removing.has(w));
  const have = new Set(out);
  const rejected: { word: string; problem: ListRejection }[] = [];
  for (const raw of ops.add ?? []) {
    const check = validateWord(raw);
    if (!check.ok) {
      rejected.push({ word: raw, problem: check.problem });
      continue;
    }
    if (have.has(check.word)) continue;
    // A list over the limit (the plan went down) keeps every word but takes no new one.
    if (out.length >= max) {
      rejected.push({ word: check.word, problem: 'list_full' });
      continue;
    }
    have.add(check.word);
    out.push(check.word);
  }
  return { words: out, rejected };
}

/** Changes to a list since a version, as the server sends them (GET/POST `since`). */
export interface ListChanges {
  add: string[];
  remove: string[];
}

/**
 * A list after the server's changes since a version: removes, then adds, with no limit and no
 * validation (the server's list is the truth, even when it is over the plan's limit after a
 * downgrade). Adding a word that is there, or removing one that is not, does nothing.
 */
export function applyListChanges(words: readonly string[], changes: Partial<ListChanges>): string[] {
  const removing = new Set(changes.remove ?? []);
  const out = words.filter((w) => !removing.has(w));
  const have = new Set(out);
  for (const w of changes.add ?? []) {
    if (have.has(w)) continue;
    have.add(w);
    out.push(w);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Offer to add a word the user keeps dismissing (plan §3.4). Kept on the device only.

export const DISMISSAL_LIMITS = {
  /** Dismissals of one word, in different texts, before the app offers to add it. */
  offerAfter: 3,
  /** Words tracked; the least recently seen go first. */
  maxEntries: 300,
  /** Words marked "never ask" that are remembered. */
  maxNever: 300,
  /** An entry not seen for this long is forgotten. */
  forgetAfterMs: 60 * 24 * 60 * 60 * 1000,
} as const;

export interface DismissalEntry {
  word: string;
  count: number;
  /** The text (or field) of the last counted dismissal: dismissing again in the same one does not count. */
  lastTextKey: string;
  /** Milliseconds since the epoch. */
  lastSeen: number;
}

export interface DismissalState {
  entries: DismissalEntry[];
  /** Words the user said never to ask about again. */
  never: string[];
}

export const emptyDismissals = (): DismissalState => ({ entries: [], never: [] });

/** The key a word is counted under: English case does not matter, Tibetan as normalised. */
function dismissalKey(word: string): string | null {
  const check = validateWord(word);
  if (!check.ok) return null;
  return check.script === 'latin' ? check.word.toLowerCase() : check.word;
}

function prune(state: DismissalState, now: number): DismissalState {
  const entries = state.entries
    .filter((e) => now - e.lastSeen < DISMISSAL_LIMITS.forgetAfterMs)
    .sort((a, b) => b.lastSeen - a.lastSeen)
    .slice(0, DISMISSAL_LIMITS.maxEntries);
  return { entries, never: state.never.slice(-DISMISSAL_LIMITS.maxNever) };
}

/**
 * The user dismissed a card on `word` (the card's span) in the text `textKey`. Counts once per text;
 * ignored for a span that is not one valid entry and for words marked "never".
 */
export function noteDismissal(state: DismissalState, word: string, textKey: string, now: number): DismissalState {
  state = prune(state, now); // a forgotten entry starts again from 1
  const key = dismissalKey(word);
  if (key === null || state.never.includes(key)) return prune(state, now);
  const old = state.entries.find((e) => e.word === key);
  const counted = !old || old.lastTextKey !== textKey;
  const entry: DismissalEntry = { word: key, count: (old?.count ?? 0) + (counted ? 1 : 0), lastTextKey: textKey, lastSeen: now };
  return prune({ entries: [entry, ...state.entries.filter((e) => e !== old)], never: state.never }, now);
}

/** Whether the next card on `word` should offer to add it to the dictionary. */
export function shouldOffer(state: DismissalState, word: string): boolean {
  const key = dismissalKey(word);
  if (key === null || state.never.includes(key)) return false;
  return (state.entries.find((e) => e.word === key)?.count ?? 0) >= DISMISSAL_LIMITS.offerAfter;
}

/**
 * The user's answer to the offer. `add`: the word goes to the dictionary (the caller adds it) and is
 * no longer counted. `not_now`: counting starts again. `never`: never asked again on this device.
 */
export function answerOffer(state: DismissalState, word: string, answer: 'add' | 'not_now' | 'never', now: number): DismissalState {
  const key = dismissalKey(word);
  if (key === null) return prune(state, now);
  const entries = state.entries.filter((e) => e.word !== key);
  if (answer === 'not_now') {
    const old = state.entries.find((e) => e.word === key);
    entries.unshift({ word: key, count: 0, lastTextKey: old?.lastTextKey ?? '', lastSeen: now });
  }
  const never = answer === 'never' && !state.never.includes(key) ? [...state.never, key] : state.never;
  return prune({ entries, never }, now);
}
