import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BENCH = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const REPO = join(BENCH, '..');
export const DATA = join(BENCH, 'data');
export const RESULTS = join(BENCH, 'results');
export const PROMPTS_DIR = join(REPO, 'backend', 'src', 'modules');

export const runDir = (run) => join(RESULTS, run);
