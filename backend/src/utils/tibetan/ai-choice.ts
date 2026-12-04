/**
 * Let the model choose among the rule engine's options.
 *
 * A rule "flag" (a possible issue) knows the legal answers for a spot but not which one this sentence needs:
 * an honorific verb depends on who is respected, a past stem on what the writer meant. The model is good at
 * meaning but invents forms; the rules know the forms. So the model only picks: one of the rule's options, or
 * "keep as written". Its answer can never put a form the rules did not offer into the text.
 *
 * Pure functions, shared by the app (grammar.service.ts) and the benchmark (benchmark/scripts).
 */
import type { RuleFinding } from './rules/types';

/** At most this many spots are sent; more than that in one text is rare and makes the answer less reliable. */
export const MAX_CHOICES = 8;

export interface ChoiceSpot {
  start: number;
  end: number;
  /** The words as written. */
  original: string;
  options: string[];
  ruleId: string;
  explanation: string;
}

/** The flags worth asking about: each has a span of text and at least one option that differs from it. */
export function choiceSpots(text: string, flags: readonly RuleFinding[]): ChoiceSpot[] {
  const out: ChoiceSpot[] = [];
  for (const f of flags) {
    if (f.end <= f.start) continue;
    const original = text.slice(f.start, f.end);
    const options = [...new Set((f.options?.length ? f.options : f.replacement ? [f.replacement] : []).filter((o) => o && o !== original))];
    if (!options.length) continue;
    if (out.some((s) => s.start < f.end && f.start < s.end)) continue;
    out.push({ start: f.start, end: f.end, original, options: options.slice(0, 3), ruleId: f.ruleId, explanation: f.explanation });
    if (out.length === MAX_CHOICES) break;
  }
  return out;
}

export const CHOICE_SYSTEM_PROMPT = `You are an expert in written Tibetan grammar. A rule checker marked spots in a Tibetan text where the
writer MAY have made a mistake. For each spot it lists the only forms that can be right there. The checker
cannot see meaning; you can.

For each spot, decide from the whole text which form is correct HERE:
- 0 = keep the words as written (they are already correct in this sentence),
- 1, 2 or 3 = replace them with that option.

Keep as written unless you are sure the sentence needs the change. Respect the writer's register: do not
make the writer's own actions honorific, and do not add honorifics for people the writer speaks of plainly
elsewhere in the text.

Reply with JSON only: {"choices": [n, n, ...]} with one number per spot, in order.`;

/** The user message: the text, then the numbered spots with their options. */
export function choiceUserMessage(text: string, spots: readonly ChoiceSpot[]): string {
  const lines = spots.map((s, i) => {
    const before = text.slice(Math.max(0, s.start - 25), s.start);
    const after = text.slice(s.end, s.end + 15);
    const opts = s.options.map((o, j) => `${j + 1} = ${o}`).join(', ');
    return `${i + 1}. "${s.original}" in "…${before}[${s.original}]${after}…" — 0 = keep, ${opts}. (${s.explanation})`;
  });
  return `Text:\n${text}\n\nSpots:\n${lines.join('\n')}`;
}

/** Read the model's answer: one number per spot, 0 when missing or out of range. Null when unreadable. */
export function parseChoices(raw: string, count: number): number[] | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const list = (parsed as { choices?: unknown })?.choices;
  if (!Array.isArray(list)) return null;
  return Array.from({ length: count }, (_, i) => {
    const n = Number(list[i]);
    return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
  });
}

export interface AppliedChoice {
  spot: ChoiceSpot;
  replacement: string;
}

/** Apply the chosen options (a choice past the option list keeps the words). Spans never overlap. */
export function applyChoices(text: string, spots: readonly ChoiceSpot[], choices: readonly number[]): { text: string; applied: AppliedChoice[]; kept: ChoiceSpot[] } {
  const applied: AppliedChoice[] = [];
  const kept: ChoiceSpot[] = [];
  spots.forEach((s, i) => {
    const n = choices[i] ?? 0;
    if (n >= 1 && n <= s.options.length) applied.push({ spot: s, replacement: s.options[n - 1] });
    else kept.push(s);
  });
  let out = text;
  for (const a of [...applied].sort((x, y) => y.spot.start - x.spot.start)) out = out.slice(0, a.spot.start) + a.replacement + out.slice(a.spot.end);
  return { text: out, applied, kept };
}

/**
 * The other way to ask: put the spots into the first grammar request, so one call both corrects the text and
 * chooses. Appended to the user message; '' when there is nothing to ask.
 */
export function choiceHint(spots: readonly ChoiceSpot[]): string {
  if (!spots.length) return '';
  const lines = spots.map((s, i) => `${i + 1}. "${s.original}" → ${s.options.join(' / ')} (${s.explanation})`);
  return `\n\nA rule checker marked these spots as possible mistakes. It cannot see meaning. Change a spot only to one of the forms listed, and only when this sentence needs it; otherwise keep the words as written:\n${lines.join('\n')}`;
}
