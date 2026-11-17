/**
 * Safety and coverage of the Tibetan rule engine on its own (no model), on the reviewed benchmark (734 cases)
 * and the draft cases (571). Prints a report; fails only when the rules CHANGE a reviewed correct text.
 *
 *   npx jest tests/eval/tibetan-rules-safety.test.ts            all rule groups
 *   RULE_GROUPS=verb,order npx jest tests/eval/tibetan-rules-safety.test.ts   only these groups (+ nothing else)
 *   SAFETY_OUT=/path/report.md  also write the full report there
 *
 * Measures, per case file:
 *   - auto fixes on correct text (the `expected` of every case, and clean cases): must be 0;
 *   - flags on correct text, by rule: noise the user would see; keep it low and explain what is left;
 *   - gold errors the auto fixes repair when the rules run alone on the input, by kind;
 *   - gold errors a flag points at (span overlaps the gold error, and an option equals the gold fix when given).
 */
import fs from 'node:fs';
import path from 'node:path';
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import type { RuleGroup } from '../../src/utils/tibetan/rules/types';

interface GoldError { type: string; subtype: string; wrong: string; right: string }
interface GoldCase { id: string; input: string; expected: string; errors: GoldError[] }

const ROOT = path.join(__dirname, '../../..');
const FILES = [
  { name: 'reviewed', file: path.join(ROOT, 'benchmark/data/grammar/bo.jsonl'), strict: true },
  { name: 'draft', file: path.join(ROOT, 'benchmark/research/tibetan-engine/cases/grammar-bo-draft-2026-11-09.jsonl'), strict: false },
];
const groups = process.env.RULE_GROUPS ? (process.env.RULE_GROUPS.split(',') as RuleGroup[]) : undefined;

function read(file: string): GoldCase[] {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as GoldCase);
}

function goldSpans(c: GoldCase): Array<{ start: number; end: number } | null> {
  let work = c.input;
  const done: Array<{ at: number; delta: number }> = [];
  return c.errors.map((e) => {
    const at = e.wrong === '' ? -1 : work.indexOf(e.wrong);
    if (at < 0) return null;
    const shift = done.filter((d) => d.at < at).reduce((s, d) => s + d.delta, 0);
    work = work.slice(0, at) + e.right + work.slice(at + e.wrong.length);
    done.push({ at, delta: e.right.length - e.wrong.length });
    return { start: at - shift, end: at - shift + e.wrong.length };
  });
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '–');

describe('Tibetan rule engine: safety and coverage', () => {
  it('never changes a reviewed correct text', () => {
    const lines: string[] = [`# Tibetan rule engine alone${groups ? ` (groups: ${groups.join(', ')})` : ''}`, ''];
    let strictBroken = 0;
    for (const f of FILES) {
      if (!fs.existsSync(f.file)) continue;
      const cases = read(f.file);
      const broken: string[] = [];
      const flagNoise: Record<string, string[]> = {};
      const bySub: Record<string, { n: number; fixed: number; flagged: number }> = {};
      const misses: Record<string, string[]> = {};
      let gold = 0, fixed = 0, flagged = 0, exact = 0, errorCases = 0;
      for (const c of cases) {
        // correct text in: nothing may change
        const clean = runTibetanRules(c.expected, { groups });
        if (clean.text !== c.expected) broken.push(`${c.id}  [${clean.applied.map((a) => a.ruleId).join(',')}]  ${c.expected}  →  ${clean.text}`);
        for (const fl of clean.flags) (flagNoise[fl.ruleId] ??= []).push(`${c.id}  ${c.expected.slice(fl.start, fl.end)} → ${(fl.options ?? [fl.replacement]).join(' / ')}`);
        if (!c.errors.length) continue;
        errorCases++;
        // rules alone on the wrong text
        const r = runTibetanRules(c.input, { groups });
        if (r.text === c.expected) exact++;
        const spans = goldSpans(c);
        const inputFlags = runTibetanRules(c.input, { groups: groups }).flags; // flags on the text after auto fixes
        let prevEnd = 0;
        c.errors.forEach((e, j) => {
          const g = spans[j];
          bySub[e.subtype] ??= { n: 0, fixed: 0, flagged: 0 };
          bySub[e.subtype].n++;
          gold++;
          let ok = false;
          let fl = false;
          if (g) {
            const before = c.input.slice(Math.max(prevEnd, g.start - 6), g.start);
            ok = r.text.includes(before + e.right) && (e.wrong === e.right || !r.text.includes(before + e.wrong) || (before + e.right).includes(before + e.wrong));
            // a flag counts when it sits on the still-wrong text and (if it offers options) one option gives the gold text
            if (!ok) {
              const at = r.text.indexOf(before + e.wrong);
              if (at >= 0) {
                const s0 = at + before.length;
                const s1 = s0 + e.wrong.length;
                fl = inputFlags.some((x) => x.start < s1 + 1 && s0 < x.end + 1 && (!(x.options?.length) || x.options.some((o) => (r.text.slice(0, x.start) + o + r.text.slice(x.end)).includes(before + e.right))));
              }
            }
            prevEnd = g.end;
          }
          if (ok) { fixed++; bySub[e.subtype].fixed++; }
          else if (fl) { flagged++; bySub[e.subtype].flagged++; }
          else (misses[e.subtype] ??= []).push(`${c.id}  ${e.wrong} → ${e.right}`);
        });
      }
      if (f.strict) strictBroken += broken.length;
      const noise = Object.entries(flagNoise).sort((a, b) => b[1].length - a[1].length);
      lines.push(`## ${f.name}: ${cases.length} cases (${errorCases} with errors)`, '',
        `| Measure | Result |`, `|---|---|`,
        `| Correct texts CHANGED by auto rules (must be 0) | ${broken.length} |`,
        `| Flags shown on correct texts | ${noise.reduce((s, [, v]) => s + v.length, 0)} (${noise.map(([k, v]) => `${k}: ${v.length}`).join(', ') || 'none'}) |`,
        `| Gold errors fixed by auto rules | ${fixed} / ${gold} (${pct(fixed, gold)}) |`,
        `| Gold errors pointed at by a flag | ${flagged} / ${gold} (${pct(flagged, gold)}) |`,
        `| Fixed or flagged | ${fixed + flagged} / ${gold} (${pct(fixed + flagged, gold)}) |`,
        `| Cases fully fixed by auto rules | ${exact} / ${errorCases} (${pct(exact, errorCases)}) |`, '',
        `| Kind | Errors | Auto-fixed | Flagged | Missed |`, `|---|---|---|---|---|`,
        ...Object.entries(bySub).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `| ${k} | ${v.n} | ${v.fixed} | ${v.flagged} | ${v.n - v.fixed - v.flagged} |`), '',
        `### Correct texts changed`, '```', ...(broken.length ? broken : ['none']), '```', '',
        `### Flags on correct texts`, '```', ...(noise.length ? noise.flatMap(([k, v]) => [`[${k}] ${v.length}`, ...v.slice(0, 40).map((x) => `   ${x}`)]) : ['none']), '```', '',
        `### Missed`, '```', ...Object.entries(misses).sort((a, b) => b[1].length - a[1].length).flatMap(([k, v]) => [`[${k}] ${v.length}`, ...v.slice(0, 60).map((x) => `   ${x}`)]), '```', '');
    }
    const report = lines.join('\n');
    if (process.env.SAFETY_OUT) fs.writeFileSync(process.env.SAFETY_OUT, report);
    // eslint-disable-next-line no-console
    console.log(report.split('### Missed')[0].split('### Flags on correct texts')[0] + '\n(set SAFETY_OUT=<file> for the full lists)');
    expect(strictBroken).toBe(0);
  });
});
