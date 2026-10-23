import { readFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function readJsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

/** Append one line; writes to a file are serialised through a per-file promise chain. */
const chains = new Map();
export function appendJsonl(file, obj) {
  const prev = chains.get(file) ?? Promise.resolve();
  const next = prev.then(() => {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, JSON.stringify(obj) + '\n');
  });
  chains.set(file, next.catch(() => {}));
  return next;
}
