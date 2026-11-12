// Experiment: does asking the model for edits (instead of the whole corrected text) cut Tibetan cost
// without hurting accuracy?  Same cases, same models, two output formats:
//   A  "fixed_text": the app's real prompt (model rewrites the whole text)
//   B  "edits"     : model returns only [{wrong,right}]; code applies them (no positions, no explanations)
// Usage: node format-test.mjs [--models id1,id2] [--per 15,30,15] [--clean 6] [--out name]
import fs from 'node:fs';
import path from 'node:path';
import { readEnv, keyFor } from '../../scripts/lib/env.mjs';
import { CALLERS, transient } from '../../scripts/lib/providers.mjs';
import { loadPrompts, buildMessages } from '../../scripts/lib/prompts.mjs';
import { parseOutput } from '../../scripts/lib/parse.mjs';
import { norm, grammarDetection } from '../../scripts/lib/metrics.mjs';
import { seededShuffle, lengthBucket } from '../../scripts/lib/data.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const MODELS = (arg('models', 'gemini-2.5-flash-lite,deepseek/deepseek-v4.1-flash,qwen/qwen3.7-flash,inclusionai/ling-3.0-flash,gpt-5.4-mini,claude-haiku-5-5,claude-sonnet-5-5')).split(',');
const PER = arg('per', '15,30,15').split(',').map(Number); // short, medium, long
const CLEAN = Number(arg('clean', '6'));
const FORMATS = arg('formats', 'fixed_text,edits').split(',');
const OUT = arg('out', 'format-test');
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, '../../models.json'), 'utf8'));
const models = MODELS.map((id) => { const m = cfg.models.find((x) => x.id === id); if (!m) throw new Error('unknown model ' + id); return { ...cfg.defaults, ...m }; });

// ---- cases ---------------------------------------------------------------------------------
const all = fs.readFileSync(path.join(HERE, '../../data/grammar/bo.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
const withErr = all.filter((c) => c.errors.length), clean = all.filter((c) => !c.errors.length);
const pick = (bucket, n) => seededShuffle(withErr.filter((c) => lengthBucket(c.input) === bucket), 7).slice(0, n);
const cases = [...pick('short', PER[0]), ...pick('medium', PER[1]), ...pick('long', PER[2]), ...seededShuffle(clean, 7).slice(0, CLEAN)];

// ---- prompts -------------------------------------------------------------------------------
const { prompts } = loadPrompts();
const EDITS_SYSTEM = `You are a Tibetan proofreader. Find the mistakes in the user's Tibetan text and list only the fixes.

Mistakes to fix: spelling; grammar, including particle agreement (genitive, ergative, la-don, concessive, connective and sentence-final particles must agree with the final letter of the syllable before them); missing or extra tsheg (་); missing or wrong shad (།); honorific versus plain words. Change nothing else. Do not paraphrase or improve style.

Return ONLY this JSON, no markdown, no explanation:
{"edits":[{"wrong":"...","right":"..."}]}

Rules:
- "wrong" is an exact copy of a short span from the input that contains the mistake (the wrong word, plus the syllable before it when that is needed to find it).
- "right" is that same span, corrected.
- Only list spans that are actually wrong: "right" must differ from "wrong". Never list a correct span.
- List edits in the order they appear in the text. Never return the whole text.
- If nothing is wrong, return {"edits":[]}.`;

import { learnHonorifics } from './diff.mjs';
const testIds = new Set(cases.map((c) => c.id));
const LEX = learnHonorifics(all.filter((c) => !testIds.has(c.id)).flatMap((c) => c.errors.filter((e) => e.subtype === 'honorific_mismatch')));
const CHECKLIST = `

=== TIBETAN CHECKLIST (apply to Tibetan text) ===
1. Honorifics: when the subject, or the person spoken to or about, is respected (a teacher, lama, elder, parent of a respected person; words like རྒན་ལགས, བླ་མ, ཨ་ཕ་ལགས, ཁོང), their actions, body parts and belongings take honorific words. Replace a plain word with its honorific. Never make the writer's own actions honorific.
2. Ergative: the doer of a completed action takes the ergative (ང→ངས, ཁོ→ཁོས, a name + གིས/ཀྱིས/གྱིས as the final letter requires). Add it when it is missing.
3. Particles must agree with the final letter of the syllable before them (genitive, ergative, la-don, concessive, connective, sentence-final).
4. A tsheg (་) belongs between syllables; a shad (།) ends a sentence (no tsheg before it except after ང).
Return the same JSON as before.`;
const LEX_TEXT = `
Common plain -> honorific words: ${LEX.map((h) => h.plain.join('་') + '→' + h.honorific.join('་')).join(', ')}.`;

function checklistMessages(c, withLex) { const m = buildMessages(prompts, c); return { system: m.system + CHECKLIST + (withLex ? LEX_TEXT : ''), user: m.user }; }

function editsMessages(c) { return { system: EDITS_SYSTEM, user: c.input }; }

function parseEdits(raw) {
  const t = (raw ?? '').trim().replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { const j = JSON.parse(t.slice(a, b + 1)); return Array.isArray(j.edits) ? j.edits.filter((e) => typeof e?.wrong === 'string' && typeof e?.right === 'string') : null; } catch { return null; }
}

/** Apply edits left to right; an edit whose "wrong" is not in the text is reported, not guessed. */
function applyEdits(input, edits) {
  let text = input, cursor = 0, unapplied = 0;
  for (const e of edits) {
    if (e.wrong === e.right || e.wrong === '') { if (e.wrong === '') unapplied++; continue; }
    let at = text.indexOf(e.wrong, cursor);
    if (at < 0) at = text.indexOf(e.wrong);
    if (at < 0) { unapplied++; continue; }
    text = text.slice(0, at) + e.right + text.slice(at + e.wrong.length);
    cursor = at + e.right.length;
  }
  return { text, unapplied };
}

// ---- running -------------------------------------------------------------------------------
const env = readEnv();
const keys = {};
for (const m of models) keys[m.provider] ??= keyFor(env, m.provider);
const resultFile = path.join(HERE, 'results', OUT + '.jsonl');
fs.mkdirSync(path.dirname(resultFile), { recursive: true });
const done = new Set(fs.existsSync(resultFile) ? fs.readFileSync(resultFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => { const r = JSON.parse(l); return `${r.model}|${r.format}|${r.case}`; }) : []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sems = {};
const acquire = async (m) => { sems[m.id] ??= { n: 0, q: [] }; const s = sems[m.id]; const max = m.maxConcurrent ?? 8; if (s.n < max) { s.n++; return; } await new Promise((r) => s.q.push(r)); };
const release = (m) => { const s = sems[m.id]; const nx = s.q.shift(); if (nx) nx(); else s.n--; };

async function call(m, msgs) {
  let res;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), m.timeoutMs);
    try {
      res = await CALLERS[m.provider]({ key: keys[m.provider], model: m.id, system: msgs.system, user: msgs.user, temperature: m.temperature, maxOutputTokens: m.maxOutputTokens, signal: ctrl.signal, routing: m.openrouterProvider ?? null, reasoningEffort: m.reasoningEffort ?? null });
    } catch (e) { res = { ok: false, ms: m.timeoutMs, status: 0, error: e.name === 'AbortError' ? 'timeout' : e.message }; } finally { clearTimeout(timer); }
    if (res.ok || !transient(res)) break;
    await sleep(2000 * 2 ** (attempt - 1));
  }
  return res;
}

const jobs = [];
for (const m of models) for (const c of cases) for (const format of FORMATS) if (!done.has(`${m.id}|${format}|${c.id}`)) jobs.push({ m, c, format });
console.log(`models ${models.length}  cases ${cases.length}  jobs ${jobs.length}`);

let finished = 0, cost = 0;
async function runJob({ m, c, format }) {
  await acquire(m);
  try {
    const msgs = format === 'fixed_text' ? buildMessages(prompts, c) : format === 'edits' ? editsMessages(c) : checklistMessages(c, format === 'checklist_lex');
    const res = await call(m, msgs);
    let finalText = null, unapplied = 0, parsedOk = false, nEdits = null;
    if (res.ok) {
      if (format !== 'edits') { const p = parseOutput('grammar', res.text); if (p.ok) { parsedOk = true; finalText = p.text; } }
      else { const ed = parseEdits(res.text); if (ed) { parsedOk = true; nEdits = ed.length; const a = applyEdits(c.input, ed); finalText = a.text; unapplied = a.unapplied; } }
    }
    const price = m.price ? ((res.in_tokens ?? 0) * m.price.in + (res.out_tokens ?? 0) * m.price.out) / 1e6 : null;
    const row = { model: m.id, format, case: c.id, bucket: lengthBucket(c.input), clean: c.errors.length === 0, ok: !!res.ok, parsed: parsedOk, error: res.ok ? null : res.error, raw: res.text ?? null, final: finalText, unapplied, nEdits, ms: Math.round(res.ms ?? 0), in_tokens: res.in_tokens ?? null, out_tokens: res.out_tokens ?? null, cost_usd: res.cost_usd ?? price };
    fs.appendFileSync(resultFile, JSON.stringify(row) + '\n');
    cost += row.cost_usd ?? 0;
  } finally { release(m); }
  if (++finished % 50 === 0) console.log(`  ${finished}/${jobs.length}  $${cost.toFixed(3)}`);
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 24 }, async () => { while (queue.length) await runJob(queue.shift()); }));
console.log(`done: ${finished} calls, $${cost.toFixed(3)} -> ${resultFile}`);
