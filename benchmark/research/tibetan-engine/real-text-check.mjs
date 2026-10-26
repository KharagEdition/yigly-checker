// Run the particle rules over natural, human-reviewed Tibetan and list what they flag.
import fs from 'node:fs';
import { detectParticleErrors, setLexicon } from './engine.mjs';
import { loadDict } from '../segmenter/segment.mjs';
if (process.argv[3] === 'lex') setLexicon(loadDict());

const file = process.argv[2];
const text = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
// tolerate the broken line in the reviewer file: join lines that do not start a JSON object
const lines = []; for (const l of text.split('\n')) { if (l.startsWith('{') || !lines.length) lines.push(l); else lines[lines.length - 1] += l; }
const items = lines.filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
let texts = 0, flagged = 0, total = 0;
const bySub = {};
const samples = [];
for (const it of items) {
  const t = it.input ?? it.text;
  if (!t) continue;
  texts++;
  const iss = detectParticleErrors(t).filter((i) => process.argv[4] === "all" || !i.risky);
  if (iss.length) flagged++;
  total += iss.length;
  for (const i of iss) { bySub[i.subtype] = (bySub[i.subtype] || 0) + 1; if (samples.length < 60) samples.push(`${i.subtype}  ${t.slice(Math.max(0, i.start - 10), i.end + 6)}   [${i.found} → ${i.suggest}]`); }
}
console.log({ texts, textsWithFlags: flagged, totalFlags: total, perText: (total / texts).toFixed(2), bySub });
console.log(samples.join('\n'));
