import fs from 'node:fs';
import { learnHonorifics } from './diff.mjs';

const cs = fs.readFileSync('../../data/grammar/bo.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const errs = cs.flatMap((c) => c.errors.filter((e) => e.subtype === 'honorific_mismatch'));
const lex = learnHonorifics(errs);
console.log('honorific errors', errs.length, 'distinct pairs', lex.length);
const freq = {};
for (const e of errs) freq[e.wrong + '>' + e.right] = (freq[e.wrong + '>' + e.right] || 0) + 1;
for (const h of lex) console.log(h.plain.join('་'), '→', h.honorific.join('་'));
