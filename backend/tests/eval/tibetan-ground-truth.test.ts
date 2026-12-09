/**
 * Ground-truth check for Tibetan grammar, end to end through the real grammar service.
 *
 * For every reviewed case the (fake) model answers with the ground-truth fix, so the only thing under
 * test is OUR code: language detection, text cleaning, the rule safety net, the word-level diff and the
 * reasons. Then the corrections are applied the way the web app and the Android app apply them.
 *
 * It answers: does the user see the same errors, at the same places, with the same fix, as the ground
 * truth defines? A report is printed and written next to the research results.
 *
 *   GT_FILE=/path/to/bo.jsonl npx jest tests/eval/tibetan-ground-truth.test.ts
 * Without GT_FILE it uses benchmark/data/grammar/bo.jsonl.
 * GT_DUMP=/path/file.json also writes the API responses, for the Android app's own test
 * (Android/.../TibetanGroundTruthTest.kt), so the app's real apply logic runs on them.
 */

import fs from 'node:fs';
import path from 'node:path';

const mockEnv: Record<string, unknown> = {
  PORT: '3000',
  NODE_ENV: 'test',
  JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
  AI_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'test-key',
  GEMINI_MODEL: 'gemini-2.5-flash-lite',
  AI_ENGLISH_CHAIN_ENABLED: false,
  AI_FALLBACK_ENABLED: false,
  TIBETAN_RULES_ENABLED: true,
  TIBETAN_PROMPT_HINTS_ENABLED: true,
  REDIS_URL: undefined,
};
const modelAnswer = jest.fn();
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: (...a: unknown[]) => modelAnswer(...a), stream: jest.fn(), model: {} })),
  getAiProviderForTask: jest.fn(() => ({ invoke: (...a: unknown[]) => modelAnswer(...a), stream: jest.fn(), model: {} })),
  getAiProviderForModel: jest.fn(() => ({ invoke: (...a: unknown[]) => modelAnswer(...a), stream: jest.fn(), model: {} })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/repositories/token-quota.repository', () => ({ tokenQuotaRepository: { recordUsage: jest.fn() } }));
jest.mock('../../src/config/env', () => ({ env: mockEnv }));

import { grammarService } from '../../src/modules/grammar/grammar.service';
import { analyzeTibetan } from '../../src/utils/tibetan/classify';
import type { GrammarCorrection } from '../../src/types';

jest.setTimeout(600_000);

interface GoldError { type: string; subtype: string; wrong: string; right: string; explanation: string }
interface GoldCase { id: string; input: string; expected: string; errors: GoldError[] }

const FILE = process.env.GT_FILE || path.join(__dirname, '../../../benchmark/data/grammar/bo.jsonl');
const REPO_FILE = path.join(__dirname, '../../../benchmark/data/grammar/bo.jsonl');
const OUT_DIR = path.join(__dirname, '../../../benchmark/research/tibetan-engine/results');

function readJsonl(file: string): GoldCase[] {
  const lines: string[] = [];
  for (const l of fs.readFileSync(file, 'utf8').replace(/\r/g, '').split('\n')) {
    if (!l.trim()) continue;
    if (l.startsWith('{') || lines.length === 0) lines.push(l);
    else lines[lines.length - 1] += l; // a record broken over two lines
  }
  return lines.map((l) => JSON.parse(l) as GoldCase);
}

/** Where each gold error sits in the ORIGINAL input (errors are applied in order, first occurrence). */
function goldSpans(c: GoldCase): Array<{ e: GoldError; start: number; end: number } | null> {
  let work = c.input;
  const applied: Array<{ at: number; delta: number }> = [];
  return c.errors.map((e) => {
    const at = e.wrong === '' ? -1 : work.indexOf(e.wrong);
    if (at < 0) return null;
    const shift = applied.filter((a) => a.at < at).reduce((s, a) => s + a.delta, 0);
    work = work.slice(0, at) + e.right + work.slice(at + e.wrong.length);
    applied.push({ at, delta: e.right.length - e.wrong.length });
    const start = at - shift;
    return { e, start, end: start + e.wrong.length };
  });
}

/** Strings the user sees for a gold error and for our correction, reduced to "what changed". */
function core(wrong: string, right: string): [string, string] {
  let p = 0;
  while (p < wrong.length && p < right.length && wrong[p] === right[p]) p++;
  let q = 0;
  while (q < wrong.length - p && q < right.length - p && wrong[wrong.length - 1 - q] === right[right.length - 1 - q]) q++;
  return [wrong.slice(p, wrong.length - q), right.slice(p, right.length - q)];
}

// ── how the clients apply corrections (ported line by line) ──────────────────────────────────
/** Web: Web/landing/src/app/writing/page.tsx applySuggestion, one at a time, shifting later offsets. */
function webApplyOneByOne(text: string, corrections: GrammarCorrection[], order: 'listed' | 'reverse'): string {
  let ui = corrections.map((c, i) => ({ id: i, start: c.start_index, end: c.end_index, original: c.original, suggestion: c.replacement }));
  const ids = ui.map((u) => u.id);
  if (order === 'reverse') ids.reverse();
  for (const id of ids) {
    const corr = ui.find((u) => u.id === id);
    if (!corr) continue;
    let start = corr.start;
    if (text.slice(start, corr.end) !== corr.original) {
      start = text.indexOf(corr.original);
      if (start < 0 || corr.original === '') continue;
    }
    const end = start + corr.original.length;
    const delta = corr.suggestion.length - corr.original.length;
    text = text.slice(0, start) + corr.suggestion + text.slice(end);
    ui = ui.filter((c) => c.id !== id).map((c) => (c.start >= end ? { ...c, start: c.start + delta, end: c.end + delta } : c));
  }
  return text;
}

/** Android: CheckSession.locate + applyAll (Accept all, back to front). */
function androidLocate(c: { start: number; end: number; original: string }, text: string): [number, number] | null {
  if (c.start >= 0 && c.start <= c.end && c.end <= text.length && text.substring(c.start, c.end) === c.original) return [c.start, c.end];
  if (c.original === '') return null;
  const from = Math.max(0, c.start - 40);
  const found = text.indexOf(c.original, from);
  if (found < 0 || found > c.start + 40) return null;
  return [found, found + c.original.length];
}
function androidAcceptAll(text: string, corrections: GrammarCorrection[]): string {
  const issues = corrections.filter((c) => c.replacement !== c.original).map((c) => ({ start: c.start_index, end: c.end_index, original: c.original, replacement: c.replacement }));
  let result = text;
  for (const issue of [...issues].sort((a, b) => b.start - a.start)) {
    const r = androidLocate(issue, text);
    if (!r) continue;
    result = result.slice(0, r[0]) + issue.replacement + result.slice(r[1]);
  }
  return result;
}
/** Android: CheckSession.accept, one fix at a time from the top. */
function androidAcceptOneByOne(text: string, corrections: GrammarCorrection[]): string {
  let issues = corrections.filter((c) => c.replacement !== c.original).map((c, id) => ({ id, start: c.start_index, end: c.end_index, original: c.original, replacement: c.replacement }));
  while (issues.length) {
    const issue = issues[0];
    const r = androidLocate(issue, text);
    if (!r) { issues = issues.slice(1); continue; }
    text = text.slice(0, r[0]) + issue.replacement + text.slice(r[1]);
    const shift = issue.replacement.length - (r[1] - r[0]);
    issues = issues.slice(1).map((it) => (it.start >= issue.end ? { ...it, start: it.start + shift, end: it.end + shift } : it));
  }
  return text;
}

/** Apply non-overlapping edits (offsets in `text`) from the end. */
function applyAll(text: string, edits: Array<{ start_index: number; end_index: number; replacement: string }>): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start_index - a.start_index)) out = out.slice(0, e.start_index) + e.replacement + out.slice(e.end_index);
  return out;
}

const reply = (fixed: string) => JSON.stringify({ fixed_text: fixed, honorific_register: 'standard' });

describe('Tibetan ground truth, end to end', () => {
  const cases = readJsonl(FILE);
  // cases whose `expected` was changed by the reviewer: their `errors` arrays describe the OLD expected
  const repo = fs.existsSync(REPO_FILE) && FILE !== REPO_FILE ? new Map(readJsonl(REPO_FILE).map((c) => [c.id, c])) : new Map<string, GoldCase>();
  const staleIds = new Set(cases.filter((c) => repo.get(c.id) && repo.get(c.id)!.expected !== c.expected).map((c) => c.id));

  it('matches the ground truth error by error', async () => {
    const tally = {
      cases: cases.length, detectedAsTibetan: 0, rulesChangedGroundTruth: 0, correctedEqualsExpected: 0, optionalErgativeCards: 0,
      webListed: 0, webReverse: 0, androidAll: 0, androidOneByOne: 0, offsetsPointAtOriginal: 0, corrections: 0,
      goldErrors: 0, oneToOne: 0, sameFix: 0, merged: 0, split: 0, missed: 0, extra: 0, typeAgree: 0, subtypeAgree: 0, reasonIdentical: 0,
      cleanCasesWithCorrections: 0, nonNfcInputs: 0,
    };
    const problems: string[] = [];
    const stale: string[] = [];
    const bySubtype: Record<string, { n: number; oneToOne: number; subtype: number }> = {};
    const dump: unknown[] = [];

    for (const c of cases) {
      modelAnswer.mockReset();
      modelAnswer.mockResolvedValue(reply(c.expected));
      if (c.input !== c.input.normalize('NFC')) tally.nonNfcInputs++;
      const r = await grammarService.check({ text: c.input, language: 'auto' });
      if (r.language === 'bo') tally.detectedAsTibetan++;
      // Reviewer 2026-12-02: an ergative added in a present-tense clause is optional. The app leaves it out of the
      // fix and offers it as a CASE-25 card; the ground truth (written before that decision) has it applied. Such a
      // case matches when accepting those cards gives the ground truth, and the apply checks below then expect
      // the corrected text without the cards.
      const cards = (r.possibleIssues ?? []).filter((p) => p.rule_id === 'CASE-25');
      const withCards = applyAll(r.original, [...r.corrections, ...cards.map((p) => ({ start_index: p.start_index, end_index: p.end_index, replacement: p.options[0] }))]);
      const optionalOnly = r.corrected !== c.expected && cards.length > 0 && withCards === c.expected;
      const target = optionalOnly ? r.corrected : c.expected;
      if (optionalOnly) tally.optionalErgativeCards++;
      if (r.corrected === c.expected || optionalOnly) tally.correctedEqualsExpected++;
      else { tally.rulesChangedGroundTruth++; problems.push(`${c.id} RULES CHANGED THE GROUND TRUTH\n   expected ${c.expected}\n   got      ${r.corrected}`); }

      const corr = r.corrections;
      dump.push({ id: c.id, input: c.input, expected: c.expected, response: { original: r.original, corrected: r.corrected, isCorrect: r.isCorrect, language: r.language, honorificRegister: r.honorificRegister, corrections: r.corrections } });
      tally.corrections += corr.length;
      if (corr.every((x) => c.input.slice(x.start_index, x.end_index) === x.original)) tally.offsetsPointAtOriginal++;
      if (webApplyOneByOne(c.input, corr, 'listed') === target) tally.webListed++; else problems.push(`${c.id} web apply (in order) does not give expected`);
      if (webApplyOneByOne(c.input, corr, 'reverse') === target) tally.webReverse++; else problems.push(`${c.id} web apply (reverse order) does not give expected`);
      if (androidAcceptAll(c.input, corr) === target) tally.androidAll++; else problems.push(`${c.id} Android "accept all" does not give expected`);
      if (androidAcceptOneByOne(c.input, corr) === target) tally.androidOneByOne++; else problems.push(`${c.id} Android accept one by one does not give expected`);

      if (!c.errors.length) { if (corr.length) { tally.cleanCasesWithCorrections++; problems.push(`${c.id} correct text but ${corr.length} correction(s)`); } continue; }
      if (staleIds.has(c.id)) {
        stale.push(`${c.id}  (reviewer changed expected; old errors no longer apply)\n   input    ${c.input}\n   expected ${c.expected}\n   engine   ${analyzeTibetan(c.input, c.expected).map((x) => `[${x.subtype}] ${x.edit.original}→${x.edit.replacement} | ${x.explanation}`).join('\n            ')}`);
        continue;
      }

      // error-level matching by position
      const spans = goldSpans(c);
      const analysis = analyzeTibetan(c.input, r.corrected);
      const overlaps = (a0: number, a1: number, b0: number, b1: number) => (a0 < b1 && b0 < a1) || (a0 === a1 && b0 <= a0 && a0 <= b1) || (b0 === b1 && a0 <= b0 && b0 <= a1);
      const goldHits = spans.map((g) => (g ? corr.map((x, i) => (overlaps(x.start_index, x.end_index, g.start, g.end) ? i : -1)).filter((i) => i >= 0) : []));
      const corrHits = corr.map((x) => spans.map((g, j) => (g && overlaps(x.start_index, x.end_index, g.start, g.end) ? j : -1)).filter((j) => j >= 0));
      spans.forEach((g, j) => {
        tally.goldErrors++;
        const sub = c.errors[j].subtype;
        bySubtype[sub] ??= { n: 0, oneToOne: 0, subtype: 0 };
        bySubtype[sub].n++;
        const hits = goldHits[j];
        if (!g || hits.length === 0) { tally.missed++; problems.push(`${c.id} MISSED gold ${c.errors[j].wrong}→${c.errors[j].right}`); return; }
        if (hits.length > 1) { tally.split++; problems.push(`${c.id} SPLIT gold ${c.errors[j].wrong}→${c.errors[j].right} into ${hits.map((i) => `${corr[i].original}→${corr[i].replacement}`).join(' + ')}`); return; }
        const i = hits[0];
        if (corrHits[i].length > 1) { tally.merged++; problems.push(`${c.id} MERGED ${corrHits[i].map((k) => c.errors[k].wrong + '→' + c.errors[k].right).join(' + ')} into ${corr[i].original}→${corr[i].replacement}`); return; }
        tally.oneToOne++;
        bySubtype[sub].oneToOne++;
        const [gw, gr] = core(c.errors[j].wrong, c.errors[j].right);
        const [ow, or] = core(corr[i].original, corr[i].replacement);
        if (gw === ow && gr === or) tally.sameFix++;
        else problems.push(`${c.id} DIFFERENT FIX gold ${c.errors[j].wrong}→${c.errors[j].right}  ours ${corr[i].original}→${corr[i].replacement}`);
        if (corr[i].error_type === c.errors[j].type) tally.typeAgree++;
        const a = analysis.find((x) => x.edit.start === corr[i].start_index && x.edit.end === corr[i].end_index);
        if (a?.subtype === sub) { tally.subtypeAgree++; bySubtype[sub].subtype++; }
        else problems.push(`${c.id} TYPE gold ${sub} ours ${a?.subtype} (${corr[i].original}→${corr[i].replacement})`);
        if (corr[i].explanation === c.errors[j].explanation) tally.reasonIdentical++;
      });
      corrHits.forEach((h, i) => { if (h.length === 0) { tally.extra++; problems.push(`${c.id} EXTRA ${corr[i].original}→${corr[i].replacement} (${corr[i].error_type})`); } });
    }

    const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
    const t = tally;
    const counted = t.goldErrors;
    const lines = [
      `# Tibetan ground-truth check`,
      ``,
      `File: ${FILE}  (${t.cases} cases; ${staleIds.size} with an expected the reviewer changed, listed at the end)`,
      `The model's answer is the ground-truth fix, so this measures only our code. Run ${new Date().toISOString()}.`,
      ``,
      `## Whole text`,
      `| Check | Result |`,
      `|---|---|`,
      `| Detected as Tibetan (language: auto, as Android sends) | ${t.detectedAsTibetan} / ${t.cases} |`,
      `| Final corrected text equals the ground truth (rules did not change it) | ${t.correctedEqualsExpected} / ${t.cases} |`,
      `| … of which only after accepting the optional-ergative card (CASE-25) | ${t.optionalErgativeCards} |`,
      `| Every offset points at the original text | ${t.offsetsPointAtOriginal} / ${t.cases} |`,
      `| Web: applying each suggestion in order gives the ground truth | ${t.webListed} / ${t.cases} |`,
      `| Web: applying in reverse order gives the ground truth | ${t.webReverse} / ${t.cases} |`,
      `| Android: "Accept all" gives the ground truth | ${t.androidAll} / ${t.cases} |`,
      `| Android: accepting one by one gives the ground truth | ${t.androidOneByOne} / ${t.cases} |`,
      `| Already-correct texts with any correction shown | ${t.cleanCasesWithCorrections} |`,
      `| Inputs not in Unicode NFC (offset risk) | ${t.nonNfcInputs} |`,
      ``,
      `## Error by error (${counted} gold errors in cases whose errors are current)`,
      `| Check | Result |`,
      `|---|---|`,
      `| One correction for exactly one gold error | ${t.oneToOne} (${pct(t.oneToOne, counted)}) |`,
      `| ...and the same change (wrong → right) | ${t.sameFix} (${pct(t.sameFix, counted)}) |`,
      `| ...same type (spelling / grammar / punctuation / honorific) | ${t.typeAgree} (${pct(t.typeAgree, counted)}) |`,
      `| ...same detailed kind (e.g. genitive_allomorph) | ${t.subtypeAgree} (${pct(t.subtypeAgree, counted)}) |`,
      `| ...word-for-word the same reason | ${t.reasonIdentical} (${pct(t.reasonIdentical, counted)}) |`,
      `| Two gold errors shown as one correction | ${t.merged} |`,
      `| One gold error shown as two corrections | ${t.split} |`,
      `| Gold error with no correction | ${t.missed} |`,
      `| Correction with no gold error | ${t.extra} |`,
      ``,
      `## By kind of mistake`,
      `| Kind | Gold errors | One-to-one | Same kind named |`,
      `|---|---|---|---|`,
      ...Object.entries(bySubtype).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `| ${k} | ${v.n} | ${pct(v.oneToOne, v.n)} | ${pct(v.subtype, v.n)} |`),
      ``,
      `## Every difference`,
      '```',
      ...problems,
      '```',
      ``,
      `## Cases the reviewer changed (what the engine reports for the new expected)`,
      '```',
      ...stale,
      '```',
    ];
    if (process.env.GT_DUMP) fs.writeFileSync(process.env.GT_DUMP, JSON.stringify(dump));
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const outFile = path.join(OUT_DIR, `ground-truth-check${process.env.GT_FILE ? '-reviewed' : ''}.md`);
    fs.writeFileSync(outFile, lines.join('\n'));
    // eslint-disable-next-line no-console
    console.log(lines.slice(0, 45).join('\n') + `\n\nFull report: ${outFile}`);

    expect(t.detectedAsTibetan).toBe(t.cases);
    expect(t.correctedEqualsExpected).toBe(t.cases);
    expect(t.webListed).toBe(t.cases);
    expect(t.androidAll).toBe(t.cases);
  });
});
