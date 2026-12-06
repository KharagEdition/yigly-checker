/**
 * Real-text test set for the Tibetan segmenter: make a review sheet, then score a corrected one.
 * See REAL-TEXT.md in this folder. Run from backend/ (it uses backend's ts-node):
 *
 *   node -r ts-node/register/transpile-only ../tools/tibetan-segmenter/real-text-sheet.ts make \
 *     [--export <texts.jsonl> [--field input|output]] [--text <file.txt> --source <name>]... \
 *     [--per-source 500] [--per-user 20] [--seed 1] --out <sheet.csv>
 *
 *   node -r ts-node/register/transpile-only ../tools/tibetan-segmenter/real-text-sheet.ts score \
 *     --sheet <corrected.csv> --out <result.json>
 *
 * The sheet and the result hold real user text: both must be written OUTSIDE any git repository and
 * outside synced cloud folders (checked, same rule as `npm run texts:export`). Only counts and scores
 * are printed, never text.
 */
import * as fs from 'node:fs';
import { outputProblem } from '../../backend/src/safety/text-export';
import { DEFAULT_SAMPLE, makeSheet, readSheet, sampleSentences, scoreSheet, type SampleOptions, type SourceText, toCsv, topDisagreements } from './real-text';

function fail(msg: string): never {
  process.stderr.write(`${msg}\n`);
  process.exit(2);
}

function flags(argv: string[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) fail(`unexpected argument: ${a}`);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    m.set(a.slice(2), [...(m.get(a.slice(2)) ?? []), v]);
    i++;
  }
  return m;
}

const one = (f: Map<string, string[]>, k: string): string | undefined => f.get(k)?.[f.get(k)!.length - 1];
const int = (f: Map<string, string[]>, k: string, d: number): number => {
  const v = one(f, k);
  if (v === undefined) return d;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) fail(`--${k} must be a whole number of 1 or more`);
  return n;
};

function checkOut(out: string | undefined): string {
  if (!out) fail('--out is required');
  if (fs.existsSync(out)) fail('--out already exists; give a new file');
  const why = outputProblem(out);
  if (why) fail(`--out: ${why}`);
  return out;
}

/** Rows of `npm run texts:export`: Tibetan, research consent, not under 18 (checked again here). */
function* fromExport(file: string, field: string, counts: Record<string, number>): Generator<SourceText> {
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let row: Record<string, unknown>;
    try {
      row = JSON.parse(line) as Record<string, unknown>;
    } catch {
      counts['export: unreadable line'] = (counts['export: unreadable line'] ?? 0) + 1;
      continue;
    }
    if (row.research_ok !== true || row.under_18 === true) {
      counts['export: no research consent or under 18'] = (counts['export: no research consent or under 18'] ?? 0) + 1;
      continue;
    }
    const text = row[field];
    if (typeof text !== 'string' || !text) continue;
    yield { source: `app:${typeof row.feature === 'string' ? row.feature : 'unknown'}`, text, user: typeof row.uid === 'string' ? row.uid : undefined };
  }
}

function* fromText(file: string, source: string): Generator<SourceText> {
  for (const line of fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) if (line.trim()) yield { source, text: line };
}

function make(f: Map<string, string[]>): void {
  const out = checkOut(one(f, 'out'));
  const field = one(f, 'field') ?? 'input';
  if (field !== 'input' && field !== 'output') fail('--field must be input (what the user wrote) or output (after Yigly)');
  const texts = f.get('text') ?? [];
  const sources = f.get('source') ?? [];
  if (texts.length !== sources.length) fail('give one --source <name> for every --text <file>');
  const exports = f.get('export') ?? [];
  if (!texts.length && !exports.length) fail('give at least one --export <file.jsonl> or --text <file> --source <name>');
  const opts: SampleOptions = { ...DEFAULT_SAMPLE, perSource: int(f, 'per-source', DEFAULT_SAMPLE.perSource), perUser: int(f, 'per-user', DEFAULT_SAMPLE.perUser), seed: int(f, 'seed', DEFAULT_SAMPLE.seed) };
  const readCounts: Record<string, number> = {};
  function* all(): Generator<SourceText> {
    for (const e of exports) yield* fromExport(e, field, readCounts);
    for (let i = 0; i < texts.length; i++) yield* fromText(texts[i], sources[i]);
  }
  const { picked, counts } = sampleSentences(all(), opts);
  fs.writeFileSync(out, toCsv(makeSheet(picked)), { encoding: 'utf8', flag: 'wx' });
  process.stdout.write(`${JSON.stringify({ wrote: picked.length, ...counts, dropped: { ...readCounts, ...counts.dropped } }, null, 1)}\n`);
}

function score(f: Map<string, string[]>): void {
  const sheet = one(f, 'sheet');
  if (!sheet) fail('--sheet is required');
  const out = checkOut(one(f, 'out'));
  const rows = readSheet(fs.readFileSync(sheet, 'utf8'));
  const { score: sc, disagreements } = scoreSheet(rows);
  fs.writeFileSync(out, JSON.stringify({ score: sc, topDisagreements: topDisagreements(disagreements, 200) }, null, 1), { encoding: 'utf8', flag: 'wx' });
  const pct = (x: number): number => Math.round(x * 1000) / 10;
  process.stdout.write(
    `${JSON.stringify(
      {
        rows: sc.rows,
        scored: sc.scored,
        skipped: sc.skipped,
        lettersChanged: sc.changedLetters.length,
        f1: pct(sc.all.f1),
        precision: pct(sc.all.p),
        recall: pct(sc.all.r),
        sentencesAllRight: pct(sc.all.sent),
        f1ParticlesNormalised: pct(sc.particlesNormalised.f1),
        bySource: Object.fromEntries(Object.entries(sc.bySource).map(([k, v]) => [k, { rows: v.rows, f1: pct(v.f1) }])),
        disagreementsIn: out,
      },
      null,
      1,
    )}\n`,
  );
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'make') make(flags(rest));
else if (cmd === 'score') score(flags(rest));
else fail('usage: real-text-sheet.ts make|score … (see the top of this file or REAL-TEXT.md)');
