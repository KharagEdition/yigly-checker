/**
 * LIVE eval of the honorific converter on the fixed set (benchmark/data/honorific/bo.jsonl).
 * By hand only, billed, never in CI: needs real AI keys in .env and HONORIFIC_EVAL=1.
 *   HONORIFIC_EVAL=1 npx jest tests/eval/honorific-eval.test.ts --runInBand
 * Prints each case's output, whether every expect_words appears and no keep_words changed.
 * The native reviewer reads every output before AI_HONORIFIC_ENABLED is switched on
 * (docs/ai-models/HONORIFIC-CONVERTER-REVIEW.md).
 */
import fs from 'fs';
import path from 'path';
import { env } from '../../src/config/env';
import { assistService } from '../../src/modules/assist/assist.service';

const run = process.env.HONORIFIC_EVAL === '1' ? describe : describe.skip;

run('honorific converter — live eval', () => {
  const cases = fs
    .readFileSync(path.join(__dirname, '../../../benchmark/data/honorific/bo.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as { id: string; direction: 'to_honorific' | 'to_plain'; input: string; expect_words: string[]; keep_words: string[] });

  it('converts every case', async () => {
    (env as { AI_HONORIFIC_ENABLED: boolean }).AI_HONORIFIC_ENABLED = true;
    let passed = 0;
    for (const c of cases) {
      const r = await assistService.run('honorific', { text: c.input, language: 'bo', variations: 1, fresh: true, explainIn: 'auto', direction: c.direction }, `eval-${c.id}`);
      const out = r.results[0] ?? '';
      const ok = c.expect_words.every((w) => out.includes(w)) && c.keep_words.every((w) => out.includes(w));
      if (ok) passed += 1;
      console.log(`${ok ? 'PASS' : 'FAIL'} ${c.id} ${c.direction}\n  in:  ${c.input}\n  out: ${out}\n  model: ${r.meta.model}`);
    }
    console.log(`honorific eval: ${passed}/${cases.length} passed`);
  }, 600_000);
});
