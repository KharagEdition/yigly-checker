/**
 * Fair use on unlimited plans (Premium): how many AI words a user may spend in a rolling window
 * before AI pauses for them.
 *
 * Words are counted per UTC hour (`user_word_usage/{uid}.hours`, key "2026-11-26T13"). Two rolling
 * caps, both on words that went to an AI model:
 *   - `aiWordsPerWindow` over the last `windowHours` hours (default 25,000 per 5 hours);
 *   - `aiWordsPer24h` over the last 24 hours (default 300,000), the budget backstop when an admin
 *     makes the window short.
 * Past either cap, until enough old hours roll off: grammar checks get the rule-based answer (no
 * model, no words charged) and the other AI tools pause (`mode: 'rules-only'`), or every AI request
 * is refused (`mode: 'block'`). Defaults live in domain/plans.ts; `config/settings.wordLimits`
 * overrides them (admin panel).
 *
 * Owner's request 2026-11-26: heavy users of unlimited plans should not burn the AI budget, and get
 * rules instead of a hard stop. Pure module: no database imports.
 */

export type FairUseMode = 'rules-only' | 'block';

export interface FairUseLimits {
  /** Length of the rolling window, in hours (1 to 24). */
  windowHours: number;
  /** AI words allowed in the rolling window. */
  aiWordsPerWindow: number;
  /** AI words allowed in the last 24 hours. Unset or null = no 24-hour cap. */
  aiWordsPer24h?: number | null;
  /** What happens past a cap. */
  mode: FairUseMode;
}

export const MAX_WINDOW_HOURS = 24;
const HOUR_MS = 3_600_000;

/** Hourly buckets: "2026-11-26T13" -> words. */
export type HourlyWords = Record<string, number>;

/** UTC hour key for a moment: "2026-11-26T13". */
export function hourKey(now = new Date()): string {
  return now.toISOString().slice(0, 13);
}

function hourStart(key: string): number {
  return Date.parse(`${key}:00:00.000Z`);
}

/** Buckets that started less than `hours` hours before the current hour ended, oldest first. */
function bucketsIn(hours: HourlyWords, now: Date, windowHours: number): Array<{ start: number; words: number }> {
  const current = hourStart(hourKey(now));
  const oldest = current - (windowHours - 1) * HOUR_MS;
  return Object.entries(hours ?? {})
    .map(([k, words]) => ({ start: hourStart(k), words: typeof words === 'number' ? words : 0 }))
    .filter((b) => Number.isFinite(b.start) && b.start >= oldest && b.start <= current && b.words > 0)
    .sort((a, b) => a.start - b.start);
}

/** AI words in the rolling window that ends with the current hour. */
export function wordsInWindow(hours: HourlyWords, now: Date, windowHours: number): number {
  return bucketsIn(hours, now, windowHours).reduce((sum, b) => sum + b.words, 0);
}

/**
 * When usage in the window falls back under `cap`, if no more AI words are spent (past a cap none
 * are: rules are free and the other tools pause): a bucket leaves the window `windowHours` after its
 * hour started. Null when already under the cap.
 */
export function windowResetAt(hours: HourlyWords, now: Date, windowHours: number, cap: number): Date | null {
  const buckets = bucketsIn(hours, now, windowHours);
  let used = buckets.reduce((sum, b) => sum + b.words, 0);
  if (used < cap) return null;
  for (const b of buckets) {
    used -= b.words;
    if (used < cap) return new Date(b.start + windowHours * HOUR_MS);
  }
  // Unreachable (used reaches 0 < cap), kept for the type checker.
  return new Date(hourStart(hourKey(now)) + windowHours * HOUR_MS);
}

export interface FairUseStatus {
  /** True when a cap is reached: AI pauses until `resetAt`. */
  limited: boolean;
  windowHours: number;
  /** When AI is back (ISO), or null when not limited. */
  resetAt: string | null;
  /** Which cap holds AI back longest: the rolling window or the 24-hour cap. Null when not limited. */
  cap: 'window' | '24h' | null;
  mode: FairUseMode;
}

/** Is the user over a fair-use cap now, and until when? */
export function fairUseStatus(limits: FairUseLimits, hours: HourlyWords, now = new Date()): FairUseStatus {
  const windowHours = Math.min(MAX_WINDOW_HOURS, Math.max(1, Math.floor(limits.windowHours)));
  const byWindow = windowResetAt(hours, now, windowHours, limits.aiWordsPerWindow);
  const by24h = typeof limits.aiWordsPer24h === 'number' ? windowResetAt(hours, now, MAX_WINDOW_HOURS, limits.aiWordsPer24h) : null;
  // Both caps must be clear again, so AI is back at the later of the two.
  const cap = by24h && (!byWindow || by24h > byWindow) ? '24h' : byWindow ? 'window' : null;
  const resetAt = cap === '24h' ? by24h : byWindow;
  return { limited: resetAt !== null, windowHours, resetAt: resetAt?.toISOString() ?? null, cap, mode: limits.mode };
}

/** Bucket keys older than 24 hours: nothing reads them, so they are deleted on the next write. */
export function staleHourKeys(hours: HourlyWords, now = new Date()): string[] {
  const oldest = hourStart(hourKey(now)) - (MAX_WINDOW_HOURS - 1) * HOUR_MS;
  return Object.keys(hours ?? {}).filter((k) => !(hourStart(k) >= oldest));
}

/** "2 h 10 min", "45 min", "1 h": how long until `resetAt`, rounded up to the minute. */
export function untilText(resetAt: string, now = new Date()): string {
  const minutes = Math.max(1, Math.ceil((Date.parse(resetAt) - now.getTime()) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
