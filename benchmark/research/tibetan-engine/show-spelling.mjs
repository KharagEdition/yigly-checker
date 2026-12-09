// What does the classifier call "spelling" when the gold says something else?
import fs from 'node:fs';
import { analyze, setHonorificLexicon, learnHonorifics } from './diff.mjs';

const cs = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
setHonorificLexicon(learnHonorifics(cs.flatMap((c) => c.errors.filter((e) => e.subtype === 'honorific_mismatch'))));
const tally = {};
let shown = 0;
for (const c of cs.filter((c) => c.errors.length)) {
  const goldSub = c.errors.map((e) => e.subtype);
  for (const x of analyze(c.input, c.expected)) {
    if (x.subtype !== 'spelling') continue;
    // which gold error does it correspond to? (the one whose wrong text contains the original, ignoring tsheg)
    const st = (s) => s.replace(/[་\s]/g, '');
    const g = c.errors.find((e) => st(e.wrong).includes(st(x.original)) || st(e.right).includes(st(x.replacement)));
    const k = g ? g.subtype : 'NO-GOLD-MATCH';
    tally[k] = (tally[k] || 0) + 1;
    if (k !== 'spelling' && shown < 14) { shown++; console.log(k.padEnd(20), JSON.stringify(x.original), '→', JSON.stringify(x.replacement), '| gold:', g ? g.wrong + '→' + g.right : ''); }
  }
}
console.log(tally);
