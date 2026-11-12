// Loads benchmark cases from data/*.jsonl with length buckets and filters.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENCH, DATA } from './paths.mjs';

export const manifest = () => JSON.parse(readFileSync(join(BENCH, 'manifest.json'), 'utf8'));

/** short < 100 chars, medium 100–400, long > 400 (see README). */
export function lengthBucket(text) {
  const n = [...text].length;
  return n < 100 ? 'short' : n <= 400 ? 'medium' : 'long';
}

export const datasetKey = (file) => file.replace(/^data\//, '').replace(/\.jsonl$/, '').replace('/', '-'); // grammar-bo, translation-en-bo

/** Seeded shuffle so --limit slices are reproducible. */
export function seededShuffle(arr, seed) {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * opts: { datasets: ['grammar-bo', ...] | null, limit: n | null, ids: Set | null,
 *         length: 'short'|'medium'|'long'|null, reviewedOnly: bool, seed }
 * Returns [{ key, file, task, language, cases: [...] }].
 */
export function loadDatasets(opts = {}) {
  const out = [];
  for (const ds of manifest().datasets) {
    const key = datasetKey(ds.file);
    if (opts.datasets && !opts.datasets.includes(key)) continue;
    let cases = readFileSync(join(DATA, ds.file.replace(/^data\//, '')), 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l))
      .map((c) => ({ ...c, _dataset: key, _bucket: lengthBucket(c.input) }));
    if (opts.ids) cases = cases.filter((c) => opts.ids.has(c.id));
    if (opts.length) cases = cases.filter((c) => c._bucket === opts.length);
    if (opts.reviewedOnly) cases = cases.filter((c) => c.review_status === 'reviewed');
    if (opts.limit && cases.length > opts.limit) {
      // Keep the length mix: sample proportionally per bucket.
      const byB = { short: [], medium: [], long: [] };
      for (const c of cases) byB[c._bucket].push(c);
      const picked = [];
      for (const [b, arr] of Object.entries(byB)) {
        const k = Math.round((arr.length / cases.length) * opts.limit);
        picked.push(...seededShuffle(arr, (opts.seed ?? 42) + b.length).slice(0, k));
      }
      cases = picked.slice(0, opts.limit);
    }
    out.push({ key, file: ds.file, task: ds.task, language: ds.language ?? `${ds.source_lang}-${ds.target_lang}`, cases });
  }
  return out;
}
