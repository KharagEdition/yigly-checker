// Shared by the Tibetan injection tests: read the hand-segmented Esukhia corpus and load the rule engine.
// The corpus is CC-BY-4.0 and is never copied into the repo; only counts and short snippets are written.
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { REPO } from './paths.mjs';

export const SHAD = /^[།༎]+$/;
export const TIB_WORD = /^[ཀ-ྼ་]+(-[ཀ-ྼ]+)?$/;

/**
 * Compile backend TypeScript files (paths relative to backend/src) to a temp folder and require them.
 * Returns one module object per file, in order.
 */
export function loadBackend(files) {
  const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
  const list = files.map((f) => `src/${f}`).join(' ');
  execSync(`npx tsc ${list} --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const req = createRequire(import.meta.url);
  return files.map((f) => req(join(out, f.replace(/\.ts$/, '.js'))));
}

/** Undo the corpus word split (same as tibetan-real-text-sweep.mjs). */
export function unsegment(line) {
  return line
    .replace(/^﻿/, '')
    .replace(/_/g, ' ')
    .replace(/ ?\+ ?/g, '')
    .replace(/-/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .replace(/([ཀ-ྼ]) (?=[ཀ-ྼ])/g, '$1་')
    .replace(/་? *([།༎]+) */g, (_m, shad, offset, s) => `${/ང$/.test(s.slice(0, offset).replace(/་$/, '')) ? '་' : ''}${shad} `)
    .trim();
}

/** A small repeatable random number from a string, so every run injects the same mistakes. */
export function pick(seed, n) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0) % n;
}

/** Corpus tokens of one file, cut into pieces of at least 40 tokens that end on a shad. */
export function pieces(raw) {
  const res = [];
  let cur = [];
  for (const line of raw.split(/\r?\n/)) {
    for (const t of line.replace(/^﻿/, '').trim().split(/[ \t]+/).filter(Boolean)) {
      cur.push(t);
      if (SHAD.test(t) && cur.length >= 40) { res.push(cur); cur = []; }
    }
  }
  if (cur.length >= 10) res.push(cur);
  return res;
}
