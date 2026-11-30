/**
 * One test case per rule behaviour: does each Tibetan rule do what its catalogue entry says?
 *
 * Cases live in shared/rule-fixtures/tibetan-rule-cases/*.jsonl, one JSON object per line:
 *   { id, rule, kind, input, expected, why, source, status, note? }
 *   kind  'fix'  : the rule must change the text; the engine's output must equal `expected`, and a fix from `rule` must be among those applied.
 *         'flag' : the text must stay as it is, and a possible issue from `rule` must offer an option that turns it into `expected`
 *                 (`expected` equal to `input`: the rule only points at the problem and offers no fix, e.g. ORTH-07).
 *         'keep' : correct text; nothing may change and no possible issue may show (`expected` equals `input`).
 *   source 'reviewer' (from the native reviewer) | 'benchmark' (from the reviewed benchmark data) | 'claude-draft' (written from the rule's logic)
 *   status 'ok' (a native speaker confirmed the expected answer) | 'draft' (not confirmed yet) | 'known-gap' (confirmed, no rule handles it yet)
 *
 * Only confirmed cases ('ok', and reviewer cases that are not 'known-gap') fail the test run; drafts are reported, so a wrong draft
 * answer never blocks a PR. With RULE_CASES_OUT set, a run also writes a report and a reviewer sheet:
 *   RULE_CASES_OUT=<dir>  → report.md, results.json, reviewer-sheet.csv
 *   RULE_CASES_FILE=<name>.jsonl  runs one file only.
 *
 *   cd backend && npm run test:tibetan-cases   (writes to benchmark/results/tibetan-rule-cases)
 */
import fs from 'node:fs';
import path from 'node:path';
import { runTibetanRules } from '../../src/utils/tibetan/engine';

type Kind = 'fix' | 'flag' | 'keep';
interface RuleCase {
  id: string;
  rule: string;
  kind: Kind;
  input: string;
  expected: string;
  why: string;
  source: 'reviewer' | 'benchmark' | 'claude-draft';
  status: 'ok' | 'draft' | 'known-gap';
  note?: string;
  file?: string;
}
interface Outcome {
  c: RuleCase;
  pass: boolean;
  got: string;
  rulesSeen: string;
  reason: string;
}

const REPO = path.resolve(__dirname, '../../..');
const DIR = path.join(REPO, 'shared', 'rule-fixtures', 'tibetan-rule-cases');
const OUT = process.env.RULE_CASES_OUT;
const ONLY = process.env.RULE_CASES_FILE;

/** A finding's rule matches the case's rule when they are equal, or the case names a family ('HON' matches 'HON-03'). */
const sameRule = (found: string, want: string): boolean => found === want || found.startsWith(`${want}-`);

function loadCases(): RuleCase[] {
  if (!fs.existsSync(DIR)) return [];
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.jsonl') && (!ONLY || f === ONLY)).sort();
  const out: RuleCase[] = [];
  for (const f of files) {
    fs.readFileSync(path.join(DIR, f), 'utf8').split(/\r?\n/).forEach((line, n) => {
      if (!line.trim()) return;
      try {
        out.push({ ...(JSON.parse(line) as RuleCase), file: f });
      } catch {
        throw new Error(`${f}:${n + 1} is not valid JSON`);
      }
    });
  }
  return out;
}

function judge(c: RuleCase): Outcome {
  const r = runTibetanRules(c.input);
  const rulesSeen = [...r.applied.map((f) => `${f.ruleId}=auto`), ...r.flags.map((f) => `${f.ruleId}=flag`)].join(' ');
  const res = (pass: boolean, reason: string, got = r.text): Outcome => ({ c, pass, got, rulesSeen, reason });
  if (c.kind === 'keep') {
    if (r.text !== c.input) return res(false, 'correct text was changed');
    if (r.flags.length) return res(false, `possible issue shown on correct text (${r.flags.map((f) => f.ruleId).join(', ')})`);
    return res(true, '');
  }
  if (c.kind === 'fix') {
    if (r.text !== c.expected) return res(false, r.text === c.input ? 'not fixed' : 'fixed differently');
    if (!r.applied.some((f) => sameRule(f.ruleId, c.rule))) return res(false, `right text, but from another rule (${r.applied.map((f) => f.ruleId).join(', ') || 'none'})`);
    return res(true, '');
  }
  // flag
  if (r.text !== c.input) return res(false, 'the text was changed (a flag must leave it as it is)');
  const mine = r.flags.filter((f) => sameRule(f.ruleId, c.rule));
  if (!mine.length) return res(false, r.flags.length ? `possible issue from another rule (${r.flags.map((f) => f.ruleId).join(', ')})` : 'no possible issue shown');
  if (c.expected === c.input) return res(true, '');
  const choices = mine.flatMap((f) => (f.options?.length ? f.options : [f.replacement]).map((o) => r.text.slice(0, f.start) + o + r.text.slice(f.end)));
  if (!choices.includes(c.expected)) return res(false, 'shown, but no option gives the expected text', choices[0] ?? r.text);
  return res(true, '', choices.find((x) => x === c.expected));
}

const binding = (c: RuleCase): boolean => c.status === 'ok' || (c.source === 'reviewer' && c.status !== 'known-gap');

function csvCell(s: string): string {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeReport(results: Outcome[], OUT: string): void {
  fs.mkdirSync(OUT, { recursive: true });
  const rules = [...new Set(results.map((o) => o.c.rule))].sort();
  const md: string[] = ['# Tibetan rule cases', '', `${results.length} cases, ${results.filter((o) => o.pass).length} pass.`, ''];
  md.push('| Rule | Cases | Pass | Fix | Flag | Keep | Failing cases |', '|---|---|---|---|---|---|---|');
  for (const rule of rules) {
    const rs = results.filter((o) => o.c.rule === rule);
    const k = (kind: Kind) => `${rs.filter((o) => o.c.kind === kind && o.pass).length}/${rs.filter((o) => o.c.kind === kind).length}`;
    md.push(`| ${rule} | ${rs.length} | ${rs.filter((o) => o.pass).length} | ${k('fix')} | ${k('flag')} | ${k('keep')} | ${rs.filter((o) => !o.pass).map((o) => o.c.id).join(' ')} |`);
  }
  md.push('', '## Failing cases', '');
  for (const o of results.filter((x) => !x.pass)) {
    md.push(`- **${o.c.id}** (${o.c.rule}, ${o.c.kind}, ${o.c.source}/${o.c.status}): ${o.reason}`, `  - input: ${o.c.input}`, `  - want: ${o.c.expected}`, `  - got: ${o.got}`, `  - rules: ${o.rulesSeen || 'none'}`);
  }
  fs.writeFileSync(path.join(OUT, 'report.md'), md.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results.map((o) => ({ ...o.c, pass: o.pass, got: o.got, reason: o.reason, rules: o.rulesSeen })), null, 1));
  // reviewer sheet: opens in Excel / Google Sheets (UTF-8 with BOM)
  const head = ['id', 'rule', 'kind', 'why (the rule)', 'input', 'expected answer', 'Yigly gives', 'pass', 'status', 'Is the expected answer right? (yes/no)', 'Right answer if no', 'Notes'];
  const rows = results.map((o) => [o.c.id, o.c.rule, o.c.kind, o.c.why, o.c.input, o.c.expected, o.got, o.pass ? 'yes' : 'no', o.c.status, '', '', ''].map(csvCell).join(','));
  fs.writeFileSync(path.join(OUT, 'reviewer-sheet.csv'), '﻿' + [head.join(','), ...rows].join('\n') + '\n');
}

const cases = loadCases();
const results: Outcome[] = [];

describe('Tibetan rule cases', () => {
  it('case files are well formed', () => {
    const ids = new Set<string>();
    for (const c of cases) {
      expect(['fix', 'flag', 'keep']).toContain(c.kind);
      expect(c.id && c.rule && c.input && c.expected && c.why).toBeTruthy();
      if (c.kind === 'keep') expect(c.expected).toBe(c.input);
      else if (c.kind === 'fix') expect(c.expected).not.toBe(c.input);
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
    }
  });

  it('every case is judged, and confirmed cases pass', () => {
    for (const c of cases) results.push(judge(c));
    if (OUT) writeReport(results, path.resolve(OUT));
    const failing = results.filter((o) => !o.pass && binding(o.c)).map((o) => `${o.c.id}: ${o.reason} (got ${o.got})`);
    expect(failing).toEqual([]);
  });
});
