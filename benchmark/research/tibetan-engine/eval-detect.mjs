// Evaluate the rule-based particle detector against the reviewed grammar data.
//  recall      : gold particle errors the detector flags on `input`
//  false pos.  : particle "errors" flagged on the corrected `expected` text (should be zero)
import fs from 'node:fs';
import { detectParticleErrors, setLexicon } from './engine.mjs';
import { loadDict } from '../segmenter/segment.mjs';
if (process.argv[2] !== 'nolex') setLexicon(loadDict());

const cs = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const strip = (s) => s.replace(/[་\s]/g, '');
const PSUB = new Set(['genitive_allomorph', 'ergative_allomorph', 'ladon_allomorph', 'concessive_allomorph', 'connective_allomorph', 'final_particle']);

let goldN = 0, hit = 0, fpExpected = 0, extraOnInput = 0;
const missed = {}, fps = {}, bySub = {};
for (const c of cs) {
  const found = detectParticleErrors(c.input);
  const matched = new Set();
  for (const e of c.errors.filter((e) => PSUB.has(e.subtype))) {
    goldN++;
    bySub[e.subtype] ??= { n: 0, hit: 0 };
    bySub[e.subtype].n++;
    const i = found.findIndex((f, idx) => !matched.has(idx) && strip(e.wrong).includes(strip(f.found)) && strip(e.right).includes(strip(f.suggest)));
    if (i >= 0) { hit++; bySub[e.subtype].hit++; matched.add(i); }
    else (missed[e.subtype] ??= []).push([e.wrong, e.right]);
  }
  extraOnInput += found.length - matched.size;
  found.forEach((f, idx) => { if (!matched.has(idx)) (fps['INPUT-EXTRA:' + f.subtype] ??= []).push([f.found, f.suggest, c.input.slice(Math.max(0, f.start - 12), f.end + 6)]); });
  const onExp = detectParticleErrors(c.expected);
  fpExpected += onExp.length;
  onExp.forEach((f) => (fps['EXPECTED:' + f.subtype] ??= []).push([f.found, f.suggest, c.expected.slice(Math.max(0, f.start - 12), f.end + 6)]));
}
console.log({ goldParticleErrors: goldN, detected: hit, recall: ((100 * hit) / goldN).toFixed(1) + '%', extraFlagsOnInput: extraOnInput, falsePositivesOnCorrectedText: fpExpected });
for (const [k, v] of Object.entries(bySub)) console.log(' ', k, v.hit + '/' + v.n);
for (const [k, v] of Object.entries(missed)) console.log('MISSED', k, v.length, JSON.stringify(v.slice(0, 5)));
for (const [k, v] of Object.entries(fps)) console.log('FP', k, v.length, JSON.stringify(v.slice(0, 6)));
