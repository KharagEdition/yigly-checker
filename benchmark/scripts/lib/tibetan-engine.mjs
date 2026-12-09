// The backend's Tibetan engine (backend/src/utils/tibetan), compiled to CommonJS in a temp folder so the
// benchmark uses exactly the app's code: analyzeTibetan (word-level corrections) and
// applyTibetanRuleFixes (the rule safety net the app applies to the model's text).
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { REPO } from './paths.mjs';

let cached = null;

export function loadTibetanEngine() {
  if (cached) return cached;
  const out = mkdtempSync(join(tmpdir(), 'tibetan-engine-'));
  execSync(
    `npx tsc src/utils/tibetan/classify.ts src/utils/tibetan/rule-fixes.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`,
    { cwd: join(REPO, 'backend'), stdio: 'inherit' },
  );
  const require = createRequire(import.meta.url);
  cached = {
    ...require(join(out, 'utils', 'tibetan', 'classify.js')),
    ...require(join(out, 'utils', 'tibetan', 'rule-fixes.js')),
  };
  return cached;
}
