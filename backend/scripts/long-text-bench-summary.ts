/**
 * Summarise a long-text benchmark run (scripts/long-text-bench.ts) into summary.csv and summary.md next to it.
 * Medians over the runs of each cell. Reads only the results folder; no network, no keys.
 *
 *   npx ts-node --transpile-only scripts/long-text-bench-summary.ts ../benchmark/results/long-text-2026-12-10
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

interface Run {
  plan: string; task: string; words: number; units: number; chars: number; mode: string;
  chunkWords?: number; concurrency?: number; chunks: number; run: number;
  wallMs: number; firstTokenMs: number | null; firstChunkMs: number | null; slowestChunkMs: number | null;
  ok: boolean; truncatedCalls: number; inputTokens: number; outputTokens: number; costUsd: number;
  model: string; quality: number | null;
}

const dir = process.argv[2];
if (!dir) throw new Error('usage: long-text-bench-summary.ts <results dir>');
const runs: Run[] = readFileSync(join(dir, 'runs.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as Run);

function median(xs: Array<number | null | undefined>): number | null {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
}
const s = (ms: number | null) => (ms == null ? '-' : (ms / 1000).toFixed(1));
const q = (x: number | null) => (x == null ? '-' : x <= 1 ? x.toFixed(2) : x.toFixed(1));

interface Cell { key: string; rows: Run[] }
function cells(filter: (r: Run) => boolean): Cell[] {
  const map = new Map<string, Run[]>();
  for (const r of runs.filter(filter)) {
    const key = [r.plan, r.task, r.words, r.mode, r.chunkWords ?? '', r.concurrency ?? ''].join('|');
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  return [...map.entries()].map(([key, rows]) => ({ key, rows }));
}

const header = ['plan', 'task', 'model', 'words', 'units', 'chars', 'mode', 'chunk_words', 'concurrency', 'chunks', 'runs', 'ok_runs',
  'truncated_runs', 'first_token_ms', 'first_chunk_ms', 'wall_ms', 'wall_min_ms', 'wall_max_ms', 'input_tokens', 'output_tokens',
  'cost_usd', 'quality'];
const csv: string[] = [header.join(',')];
const all = cells(() => true);
for (const { rows } of all) {
  const r = rows[0];
  const walls = rows.map((x) => x.wallMs);
  csv.push([r.plan, r.task, r.model, r.words, r.units, r.chars, r.mode, r.chunkWords ?? '', r.concurrency ?? '', r.chunks, rows.length,
    rows.filter((x) => x.ok).length, rows.filter((x) => x.truncatedCalls > 0).length, median(rows.map((x) => x.firstTokenMs)),
    median(rows.map((x) => x.firstChunkMs)), median(walls), Math.min(...walls), Math.max(...walls),
    median(rows.map((x) => x.inputTokens)), median(rows.map((x) => x.outputTokens)), (median(rows.map((x) => x.costUsd)) ?? 0).toFixed(6),
    median(rows.map((x) => x.quality)) ?? ''].join(','));
}
writeFileSync(join(dir, 'summary.csv'), csv.join('\n') + '\n');

const md: string[] = [];
const tasks = [...new Set(runs.map((r) => r.task))];
md.push('## Whole text, one call (median of runs)', '',
  '| Task | Words | Units | First token s | Total s | Out tokens | OK runs | Truncated | Quality | Cost $ |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const t of tasks) {
  for (const c of cells((r) => r.plan === 'whole' && r.task === t).sort((a, b) => a.rows[0].words - b.rows[0].words)) {
    const r = c.rows[0];
    md.push(`| ${t} | ${r.words} | ${r.units} | ${s(median(c.rows.map((x) => x.firstTokenMs)))} | ${s(median(c.rows.map((x) => x.wallMs)))} | ` +
      `${median(c.rows.map((x) => x.outputTokens))} | ${c.rows.filter((x) => x.ok).length}/${c.rows.length} | ` +
      `${c.rows.filter((x) => x.truncatedCalls > 0).length} | ${q(median(c.rows.map((x) => x.quality)))} | ${(median(c.rows.map((x) => x.costUsd)) ?? 0).toFixed(5)} |`);
  }
}
for (const plan of ['chunked', 'quality']) {
  const rows = cells((r) => r.plan === plan);
  if (!rows.length) continue;
  md.push('', `## ${plan === 'chunked' ? 'Pieces in parallel' : 'Whole vs pieces, quality'} (median of runs)`, '',
    '| Task | Words | Mode | Chunk words | Conc. | Pieces | First piece s | Total s | Slowest piece s | OK runs | Truncated | Quality | Cost $ |',
    '|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const c of rows.sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }))) {
    const r = c.rows[0];
    md.push(`| ${r.task} | ${r.words} | ${r.mode} | ${r.chunkWords ?? '-'} | ${r.concurrency ?? '-'} | ${r.chunks} | ` +
      `${s(median(c.rows.map((x) => x.firstChunkMs)))} | ${s(median(c.rows.map((x) => x.wallMs)))} | ${s(median(c.rows.map((x) => x.slowestChunkMs)))} | ` +
      `${c.rows.filter((x) => x.ok).length}/${c.rows.length} | ${c.rows.filter((x) => x.truncatedCalls > 0).length} | ` +
      `${q(median(c.rows.map((x) => x.quality)))} | ${(median(c.rows.map((x) => x.costUsd)) ?? 0).toFixed(5)} |`);
  }
}
writeFileSync(join(dir, 'summary.md'), md.join('\n') + '\n');
console.log(`wrote summary.csv (${csv.length - 1} cells) and summary.md in ${dir}`);
