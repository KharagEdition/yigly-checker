/**
 * Grammar eval — runs the labeled dataset through computeCorrections() and
 * reports detection precision/recall + type accuracy, with regression
 * thresholds. Run with: `npm run eval` (or `npx jest tests/eval`).
 *
 * This exercises ONLY the deterministic diff/classification layer we own; no
 * AI provider is called, so it is fast, free, and reproducible in CI.
 */

import cases from './grammar-cases.json';
import { scoreCase, aggregate, type EvalCase, type CaseScore } from './score';

const dataset = (cases.cases as EvalCase[]);

describe('grammar eval', () => {
  const scores: CaseScore[] = dataset.map(scoreCase);

  it('prints a per-case and aggregate report', () => {
    const lines: string[] = [];
    lines.push('');
    lines.push('  id              lang  TP FP FN  spans  types');
    lines.push('  ──────────────────────────────────────────────');
    for (const s of scores) {
      lines.push(
        `  ${s.id.padEnd(15)} ${s.language.padEnd(4)}  ${s.tp}  ${s.fp}  ${s.fn}   ` +
          `${s.spanValid ? 'ok ' : 'BAD'}    ${s.typeTotal ? `${s.typeMatches}/${s.typeTotal}` : '-'}`,
      );
    }
    const en = aggregate(scores.filter((s) => s.language === 'en'));
    const bo = aggregate(scores.filter((s) => s.language === 'bo'));
    const all = aggregate(scores);
    const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
    lines.push('  ──────────────────────────────────────────────');
    lines.push(`  EN   precision=${pct(en.precision)} recall=${pct(en.recall)} f1=${pct(en.f1)} type=${pct(en.typeAccuracy)}`);
    lines.push(`  BO   precision=${pct(bo.precision)} recall=${pct(bo.recall)} f1=${pct(bo.f1)} type=${pct(bo.typeAccuracy)}`);
    lines.push(`  ALL  precision=${pct(all.precision)} recall=${pct(all.recall)} f1=${pct(all.f1)} type=${pct(all.typeAccuracy)} spansValid=${all.allSpansValid}`);
    // eslint-disable-next-line no-console
    console.log(lines.join('\n'));
    expect(scores.length).toBeGreaterThan(0);
  });

  it('all produced spans slice back to the original text', () => {
    expect(aggregate(scores).allSpansValid).toBe(true);
  });

  it('meets detection thresholds (precision ≥ 0.85, recall ≥ 0.85)', () => {
    const all = aggregate(scores);
    expect(all.precision).toBeGreaterThanOrEqual(0.85);
    expect(all.recall).toBeGreaterThanOrEqual(0.85);
  });

  it('produces no corrections for already-correct text', () => {
    for (const s of scores.filter((c) => dataset.find((d) => d.id === c.id)!.expected.length === 0)) {
      expect(s.produced).toHaveLength(0);
    }
  });
});
