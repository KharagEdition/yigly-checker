/**
 * Grammar optimization benchmark.
 *
 * Measures the two things the token-optimization was meant to improve:
 *
 *  1. OUTPUT TOKEN COST — old (verbose corrections[] + per-error explanations)
 *     vs new (fixed_text + honorific_register). We reconstruct exactly what each
 *     prompt would have made the model emit for a given (input, corrected) pair
 *     and count real BPE tokens (gpt-tokenizer, cl100k/o200k-compatible counts).
 *
 *  2. SERVER LATENCY — the new design moves correction-building onto the server
 *     (Myers diff). We time it to prove the added work is negligible.
 *
 * Quality (precision/recall) is covered separately in grammar-eval.test.ts.
 */

import { encode } from 'gpt-tokenizer';
import { computeCorrections } from '../../src/utils/grammar-diff';
import type { GrammarCorrection } from '../../src/types';

const tokens = (s: string): number => encode(s).length;

/** Reconstruct the OLD verbose model output (the schema we removed). */
function oldVerboseOutput(corrections: GrammarCorrection[], fixed: string): string {
  return JSON.stringify({
    is_correct: corrections.length === 0,
    corrections: corrections.map((c) => ({
      error_type: c.error_type,
      original: c.original,
      replacement: c.replacement,
      start_index: c.start_index,
      end_index: c.end_index,
      explanation: c.explanation,
      confidence: c.confidence,
    })),
    fixed_text: fixed,
    honorific_register: 'standard',
    suggestions: [],
  });
}

/** The NEW minimal model output. */
function newMinimalOutput(fixed: string): string {
  return JSON.stringify({ fixed_text: fixed, honorific_register: 'standard' });
}

interface Sample {
  lang: string;
  input: string;
  corrected: string;
}

// Representative samples spanning few→many errors, English + Tibetan.
const SAMPLES: Sample[] = [
  { lang: 'en', input: 'i has went too the store yesturday', corrected: 'I have gone to the store yesterday.' },
  { lang: 'en', input: 'she dont no where she are going and they was late', corrected: "She doesn't know where she is going and they were late." },
  { lang: 'en', input: 'the report need to be finsihed by tommorow otherwise we is in trouble', corrected: 'The report needs to be finished by tomorrow, otherwise we are in trouble.' },
  { lang: 'en', input: 'me and him goed to the market and buyed alot of stuff', corrected: 'He and I went to the market and bought a lot of stuff.' },
  { lang: 'en', input: 'This sentence is already correct.', corrected: 'This sentence is already correct.' },
  { lang: 'bo', input: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།', corrected: 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།' },
  { lang: 'bo', input: 'ང་བོདསྐད་སྦྱོང་གི་ཡིན', corrected: 'ང་བོད་སྐད་སྦྱོང་གི་ཡིན།' },
  { lang: 'bo', input: 'ཁོང་སློབ་གྲྭར་འགྲོ་གི་རེད', corrected: 'ཁོང་སློབ་གྲྭར་འགྲོ་གི་རེད།' },
];

describe('grammar optimization benchmark', () => {
  it('reports output-token savings (old verbose vs new minimal)', () => {
    let oldTotal = 0;
    let newTotal = 0;
    const rows: string[] = [];
    rows.push('');
    rows.push('  lang  errs   old_out  new_out  saved   reduction');
    rows.push('  ─────────────────────────────────────────────────');

    for (const s of SAMPLES) {
      const corrections = computeCorrections(s.input, s.corrected, s.lang);
      const oldOut = tokens(oldVerboseOutput(corrections, s.corrected));
      const newOut = tokens(newMinimalOutput(s.corrected));
      oldTotal += oldOut;
      newTotal += newOut;
      const saved = oldOut - newOut;
      const pct = oldOut === 0 ? 0 : (saved / oldOut) * 100;
      rows.push(
        `  ${s.lang.padEnd(4)}  ${String(corrections.length).padStart(3)}   ` +
          `${String(oldOut).padStart(6)}   ${String(newOut).padStart(6)}  ${String(saved).padStart(5)}   ${pct.toFixed(1)}%`,
      );
    }

    const totalSaved = oldTotal - newTotal;
    const totalPct = (totalSaved / oldTotal) * 100;
    rows.push('  ─────────────────────────────────────────────────');
    rows.push(`  TOTAL output tokens — old: ${oldTotal}  new: ${newTotal}  saved: ${totalSaved} (${totalPct.toFixed(1)}%)`);
    // eslint-disable-next-line no-console
    console.log(rows.join('\n'));

    // The optimization must reduce output tokens overall.
    expect(newTotal).toBeLessThan(oldTotal);
  });

  it('reports server-side diff latency (added work per request)', () => {
    const iterations = 2000;
    // Use the heaviest English sample as the hot path.
    const s = SAMPLES[3];
    // Warm up.
    for (let i = 0; i < 100; i++) computeCorrections(s.input, s.corrected, s.lang);

    const start = process.hrtime.bigint();
    for (let i = 0; i < iterations; i++) computeCorrections(s.input, s.corrected, s.lang);
    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    const perCallUs = (elapsedMs / iterations) * 1000;

    // eslint-disable-next-line no-console
    console.log(
      `\n  diff latency: ${perCallUs.toFixed(1)} µs/call ` +
        `(${(iterations / (elapsedMs / 1000)).toFixed(0)} calls/sec over ${iterations} iters)\n`,
    );

    // Sanity: the added server work must be sub-millisecond per call.
    expect(perCallUs).toBeLessThan(1000);
  });
});
