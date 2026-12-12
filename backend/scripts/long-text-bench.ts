/**
 * Long-text latency benchmark (timeout plan Step 3, backend/docs/LONG-TEXT-CHUNKING.md).
 *
 * Measures how long the app's AI tasks take as the text grows, and what splitting the text into chunks run in
 * parallel does, with the app's own prompts, routing (first model of each task's chain, pinned host) and
 * provider classes. Each call is streamed so the time to the first token is visible.
 *
 * Safe to run on a developer PC:
 * - only GEMINI_API_KEY and the OpenRouter key are read from the env file (never printed or written);
 *   nothing else from it reaches the process, so no Firebase, Redis or production Yigly service is touched;
 * - the provider classes are used without the usage-tracking wrapper (that one writes to Firestore);
 * - spend is tracked from the usage the providers report (app price table) and the run stops at --budget,
 *   counted across runs in <out>/spend.json.
 * - the texts are built from the repo's benchmark data (benchmark/data, written for the benchmark): no user text.
 *
 *   cd backend
 *   npx ts-node --transpile-only scripts/long-text-bench.ts --env-file ../../yigly-checker/backend/.env \
 *     --out ../benchmark/results/long-text-2026-12-10 --plan whole [--runs 3] [--budget 8] [--only grammar-en]
 *
 * Plans: whole (one call per text length), chunked (5,000- and 2,000-word texts in chunks), quality
 * (1,000-word texts whole vs chunked, scored against the data's expected texts / references), smoke.
 */

import { readFileSync, existsSync, mkdirSync, appendFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

// ── Arguments and environment (before any backend module is loaded) ─────────────────────────────────────
const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) {
    const next = process.argv[i + 1];
    if (next && !next.startsWith('--')) { args.set(a.slice(2), next); i++; } else args.set(a.slice(2), 'true');
  }
}
const ENV_FILE = resolve(args.get('env-file') ?? join(__dirname, '..', '.env'));
const OUT = resolve(args.get('out') ?? join(__dirname, '..', '..', 'benchmark', 'results', 'long-text'));
const PLAN = args.get('plan') ?? 'smoke';
const RUNS = Number(args.get('runs') ?? 3);
const BUDGET = Number(args.get('budget') ?? 8);
const ONLY = args.get('only')?.split(',');
const PARALLEL_CELLS = Number(args.get('parallel') ?? 2);
// A bad number would switch the spend cap off (x >= NaN is false) or run nothing: refuse to start.
for (const [name, value] of [['runs', RUNS], ['budget', BUDGET], ['parallel', PARALLEL_CELLS]] as const) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`--${name} must be a positive number`);
}
const CALL_TIMEOUT_MS = 150_000;
const DEBUG = args.has('debug');

function readKeys(file: string): { gemini?: string; openrouter?: string } {
  if (!existsSync(file)) throw new Error(`env file not found: ${file}`);
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (/^["'].*["']$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '').trim();
    out[m[1]] = v; // last one wins, like dotenv
  }
  return { gemini: out.GEMINI_API_KEY, openrouter: out.OPENROUTER_API_KEY ?? out.OpenRouter_API_KEY };
}

const keys = readKeys(ENV_FILE);
if (!keys.openrouter || !keys.gemini) throw new Error('the env file needs GEMINI_API_KEY and the OpenRouter key');
// A clean environment for the backend modules: the two keys, a throwaway JWT secret for the env schema, nothing else.
for (const name of Object.keys(process.env)) {
  if (/^(REDIS|FIREBASE|GOOGLE_APPLICATION|CACHE_KEY|SAFETY|ANALYTICS|NEW_RELIC|HEROKU|NETLIFY)/i.test(name)) delete process.env[name];
}
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(24).toString('hex');
process.env.OPENROUTER_API_KEY = keys.openrouter;
process.env.GEMINI_API_KEY = keys.gemini;

/* eslint-disable @typescript-eslint/no-require-imports -- loaded after the environment above is set */
const { ChatPromptTemplate } = require('@langchain/core/prompts') as typeof import('@langchain/core/prompts');
const { parseJsonMarkdown } = require('@langchain/core/output_parsers') as typeof import('@langchain/core/output_parsers');
const { env } = require('../src/config/env') as typeof import('../src/config/env');
const { getModelChain } = require('../src/config/model-routing') as typeof import('../src/config/model-routing');
const { getModelForTask, getProviderForModel } = require('../src/config/models') as typeof import('../src/config/models');
const { calculateCostUsd } = require('../src/providers/ai/ai.pricing') as typeof import('../src/providers/ai/ai.pricing');
const { OpenRouterProvider } = require('../src/providers/ai/openrouter.provider') as typeof import('../src/providers/ai/openrouter.provider');
const { GeminiProvider } = require('../src/providers/ai/gemini.provider') as typeof import('../src/providers/ai/gemini.provider');
const { buildGrammarPrompt } = require('../src/modules/grammar/grammar.prompt') as typeof import('../src/modules/grammar/grammar.prompt');
const { TRANSLATION_SYSTEM_PROMPT, TRANSLATION_HUMAN_TEMPLATE } = require('../src/modules/translation/translation.prompt') as typeof import('../src/modules/translation/translation.prompt');
const { buildToneSystemPrompt, TONE_HUMAN_TEMPLATE } = require('../src/modules/tone/tone.prompt') as typeof import('../src/modules/tone/tone.prompt');
const humanizePrompt = require('../src/modules/humanize/humanize.prompt') as typeof import('../src/modules/humanize/humanize.prompt');
const replyPrompt = require('../src/modules/reply/reply.prompt') as typeof import('../src/modules/reply/reply.prompt');
const { fenceSafe } = require('../src/utils/prompt-fence') as typeof import('../src/utils/prompt-fence');
const aiOutput = require('../src/utils/ai-output') as typeof import('../src/utils/ai-output');
const { splitIntoChunks, chunkEdges, mapWithLimit, textUnits } = require('../src/utils/text-chunks') as typeof import('../src/utils/text-chunks');
/* eslint-enable @typescript-eslint/no-require-imports */

// utils/ai-executor.ts and humanize.service.ts import the Firestore repositories (they would connect to
// Firebase on load), so their two small reply cleaners are repeated here, unchanged.
function cleanAiJsonResponse(raw: string): string {
  return raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
}
function extractRewrite(raw: string): string {
  let text = raw.trim();
  const fenced = text.match(/^```[a-z]*\s*\n([\s\S]*?)\n?```$/i);
  if (fenced) text = fenced[1].trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as { text?: unknown };
      if (typeof parsed.text === 'string') text = parsed.text.trim();
    } catch { /* plain text */ }
  }
  text = text.replace(/^(?:here(?:'s| is)|sure|certainly)[^\n]*:\s*\n+/i, '').trim();
  const quoted = text.match(/^["“](.*)["”]$/s);
  if (quoted) text = quoted[1].trim();
  return text;
}

import type { BaseMessage } from '@langchain/core/messages';
import type { AiTask } from '../src/config/models';

// ── Texts ───────────────────────────────────────────────────────────────────────────────────────────────
const DATA = resolve(__dirname, '..', '..', 'benchmark', 'data');
/** English words → Tibetan syllables for "the same length" (measured on benchmark/data/translation: 1.38–1.49). */
const SYLLABLES_PER_WORD = 1.43;

interface Doc { text: string; expected?: string; units: number }
interface Unit { input: string; expected: string }

function loadUnits(file: string, expectedField: 'expected' | 'reference'): Unit[] {
  return readFileSync(join(DATA, file), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    .map((r: Record<string, string>) => ({ input: r.input.trim(), expected: (r[expectedField] ?? r.input).trim() }));
}

/** The first `n` units (words / syllables) of the data, in paragraphs of `perParagraph` items. Deterministic. */
function buildDoc(units: Unit[], n: number, perParagraph: number): Doc {
  const inParas: string[] = [];
  const expParas: string[] = [];
  let count = 0;
  for (let i = 0; i < units.length && count < n; i += perParagraph) {
    const group = units.slice(i, i + perParagraph);
    const take: Unit[] = [];
    for (const u of group) {
      if (count >= n) break;
      take.push(u);
      count += textUnits(u.input);
    }
    inParas.push(take.map((u) => u.input).join(' '));
    expParas.push(take.map((u) => u.expected).join(' '));
  }
  const text = inParas.join('\n\n');
  return { text, expected: expParas.join('\n\n'), units: textUnits(text) };
}

const SOURCES = {
  enGrammar: () => loadUnits('grammar/en.jsonl', 'expected'),
  boGrammar: () => loadUnits('grammar/bo.jsonl', 'expected'),
  enBo: () => loadUnits('translation/en-bo.jsonl', 'reference'),
  boEn: () => loadUnits('translation/bo-en.jsonl', 'reference'),
};
const unitCache = new Map<string, Unit[]>();
function units(name: keyof typeof SOURCES): Unit[] {
  if (!unitCache.has(name)) unitCache.set(name, SOURCES[name]());
  return unitCache.get(name)!;
}

// ── Tasks ───────────────────────────────────────────────────────────────────────────────────────────────
interface TaskSpec {
  id: string;
  task: AiTask;
  /** Language the request is routed by (as the app does). */
  routing: 'en' | 'bo';
  /** Language of the text (for its length). */
  textLang: 'en' | 'bo';
  source: keyof typeof SOURCES;
  perParagraph: number;
  messages: (text: string) => Promise<BaseMessage[]>;
  /** True when the reply is usable the way the app checks it. */
  valid: (raw: string, input: string) => boolean;
  /** The text the answer contributes to a merged document (for chunked runs). */
  outputText: (raw: string) => string;
  chunkable: boolean;
  /** A model other than the app's first choice (a candidate behind a flag). */
  model?: string;
  /** Chunk sizes to try, in English words (Tibetan: × SYLLABLES_PER_WORD syllables). Picked around the whole-text
   *  run's "about 3 s" size for the task (output tokens per unit ÷ decode speed). */
  chunkWords?: number[];
  /** Length for the whole-vs-pieces quality comparison: the longest text the whole call still answers. */
  qualityWords?: number;
}

const tmpl = (system: string, human: string) => ChatPromptTemplate.fromMessages([['system', system], ['human', human]]);
/** As the app reads a JSON reply: cleanAiJsonResponse, then JsonOutputParser.parse (fence-aware, strict JSON). */
const json = (raw: string): Record<string, unknown> | null => {
  try { return parseJsonMarkdown(cleanAiJsonResponse(raw), JSON.parse) as Record<string, unknown>; } catch { return null; }
};

function grammarSpec(lang: 'en' | 'bo'): TaskSpec {
  const p = buildGrammarPrompt(lang, 'grammar', lang === 'bo' && env.TIBETAN_PROMPT_HINTS_ENABLED);
  const t = tmpl(p.system, p.human);
  return {
    id: `grammar-${lang}`, task: 'grammar', routing: lang, textLang: lang,
    source: lang === 'en' ? 'enGrammar' : 'boGrammar', perParagraph: 5,
    chunkWords: lang === 'en' ? [150, 300, 600] : [35, 70, 140],
    qualityWords: lang === 'en' ? 1000 : 500,
    messages: (text) => t.formatMessages({ text }),
    valid: (raw, input) => aiOutput.grammarOutputSchema(input).safeParse(json(raw)).success,
    outputText: (raw) => String(json(raw)?.fixed_text ?? ''),
    chunkable: true,
  };
}

function translationSpec(from: 'en' | 'bo'): TaskSpec {
  const t = tmpl(TRANSLATION_SYSTEM_PROMPT, TRANSLATION_HUMAN_TEMPLATE);
  const [sourceLang, targetLang] = from === 'en' ? ['English', 'Tibetan'] : ['Tibetan', 'English'];
  return {
    // The app routes English → Tibetan by the source text (English: the default model) unless the
    // AI_TIBETAN_TRANSLATION_MODEL flag is set; Tibetan source → the Tibetan chain.
    id: `translate-${from}-${from === 'en' ? 'bo' : 'en'}`, task: 'translation', routing: from, textLang: from,
    source: from === 'en' ? 'enBo' : 'boEn', perParagraph: 4,
    chunkWords: from === 'en' ? [75, 150, 300] : [75, 150, 300],
    qualityWords: from === 'en' ? 500 : 1000,
    messages: (text) => t.formatMessages({ text, sourceLang, targetLang }),
    valid: (raw, input) => aiOutput.translationOutputSchema(input).safeParse(json(raw)).success,
    outputText: (raw) => String(json(raw)?.translated_text ?? ''),
    chunkable: true,
  };
}

const TONE_VARIATIONS = 3;
const toneSpec: TaskSpec = {
  id: 'tone-en', task: 'tone', routing: 'en', textLang: 'en', source: 'enGrammar', perParagraph: 5,
  messages: (text) => tmpl(buildToneSystemPrompt('en', 'standard'), TONE_HUMAN_TEMPLATE)
    .formatMessages({ text, tone: 'standard', variations: String(TONE_VARIATIONS), language: 'English' }),
  valid: (raw, input) => aiOutput.toneOutputSchema(input, TONE_VARIATIONS).safeParse(json(raw)).success,
  outputText: (raw) => String((json(raw)?.variations as string[] | undefined)?.[0] ?? ''),
  chunkable: false,
};

const humanizeSpec: TaskSpec = {
  id: 'humanize-en', task: 'humanize', routing: 'en', textLang: 'en', source: 'enGrammar', perParagraph: 5,
  chunkWords: [150, 300, 600],
  messages: (text) => tmpl(humanizePrompt.HUMANIZE_SYSTEM_PROMPT, humanizePrompt.HUMANIZE_HUMAN_TEMPLATE).formatMessages({
    language: 'en', voice: 'natural', voice_instructions: humanizePrompt.VOICE_INSTRUCTIONS.natural, voice_block: '', text,
  }),
  valid: (raw, input) => { const t = extractRewrite(raw); return t.length > 0 && t.length <= aiOutput.maxRewriteLength(input.length); },
  outputText: (raw) => extractRewrite(raw),
  chunkable: true,
};

const REPLY_VARIATIONS = 3;
const replySpec: TaskSpec = {
  // Replies share the tone task's models (reply.service.ts).
  id: 'reply-en', task: 'tone', routing: 'en', textLang: 'en', source: 'enGrammar', perParagraph: 5,
  messages: (text) => tmpl(replyPrompt.buildReplySystemPrompt('en', 'neutral'), replyPrompt.REPLY_HUMAN_TEMPLATE).formatMessages({
    language: 'English', mood: 'neutral', variations: String(REPLY_VARIATIONS), text: fenceSafe(text), intent_block: replyPrompt.buildIntentBlock(undefined),
  }),
  valid: (raw, input) => aiOutput.variationsOutputSchema(aiOutput.maxReplyLength(input.length), REPLY_VARIATIONS).safeParse(json(raw)).success,
  outputText: (raw) => String((json(raw)?.variations as string[] | undefined)?.[0] ?? ''),
  chunkable: false,
};

/** English → Tibetan on the model AI_TIBETAN_TRANSLATION_MODEL would pick (#495, off today). */
const enBoCandidate: TaskSpec = { ...translationSpec('en'), id: 'translate-en-bo-g31', model: 'google/gemini-3.1-flash-lite' };

const TASKS: TaskSpec[] = [grammarSpec('en'), grammarSpec('bo'), translationSpec('en'), enBoCandidate, translationSpec('bo'), toneSpec, humanizeSpec, replySpec];

/** The model the app would call first for this task and language. */
function modelFor(spec: TaskSpec): string {
  return spec.model ?? getModelChain(spec.task, spec.routing)?.[0]?.model ?? getModelForTask(spec.task);
}

// ── Spend ───────────────────────────────────────────────────────────────────────────────────────────────
mkdirSync(OUT, { recursive: true });
// One run at a time per results folder: two would overwrite each other's spend count.
const LOCK = join(OUT, '.lock');
if (existsSync(LOCK)) {
  const pid = Number(readFileSync(LOCK, 'utf8'));
  let alive = false;
  try { process.kill(pid, 0); alive = true; } catch { /* gone */ }
  if (alive) throw new Error(`another run (pid ${pid}) is using ${OUT}`);
}
writeFileSync(LOCK, String(process.pid));
process.on('exit', () => { try { if (readFileSync(LOCK, 'utf8') === String(process.pid)) unlinkSync(LOCK); } catch { /* already gone */ } });
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(130));
const SPEND_FILE = join(OUT, 'spend.json');
const spend = existsSync(SPEND_FILE) ? (JSON.parse(readFileSync(SPEND_FILE, 'utf8')) as { usd: number; calls: number }) : { usd: 0, calls: 0 };
if (!Number.isFinite(spend.usd)) throw new Error(`${SPEND_FILE} has no valid usd figure; fix or delete it`);
class BudgetReached extends Error {}
function addSpend(usd: number): void {
  spend.usd += usd;
  spend.calls += 1;
  writeFileSync(SPEND_FILE, JSON.stringify({ usd: Number(spend.usd.toFixed(6)), calls: spend.calls }, null, 2));
}
function checkBudget(): void {
  if (spend.usd >= BUDGET) throw new BudgetReached(`budget of $${BUDGET} reached ($${spend.usd.toFixed(4)})`);
}

// ── One model call, streamed ────────────────────────────────────────────────────────────────────────────
interface CallRecord {
  model: string; provider: string; ok: boolean; truncated: boolean; error?: string;
  ttftMs: number | null; totalMs: number; inputTokens: number; outputTokens: number; cachedTokens: number;
  costUsd: number; finishReason: string | null; inputChars: number; outputChars: number;
}

const providers = new Map<string, { model: { stream: (m: BaseMessage[], o?: { signal?: AbortSignal }) => Promise<AsyncIterable<{ content: unknown; usage_metadata?: { input_tokens?: number; output_tokens?: number; input_token_details?: { cache_read?: number } }; response_metadata?: Record<string, unknown> }>> } }>();
function providerFor(model: string) {
  if (!providers.has(model)) {
    const p = getProviderForModel(model) === 'gemini' ? new GeminiProvider(model) : new OpenRouterProvider(model);
    providers.set(model, p as never);
  }
  return providers.get(model)!;
}

async function callModel(spec: TaskSpec, text: string): Promise<{ rec: CallRecord; raw: string }> {
  checkBudget();
  const model = modelFor(spec);
  const gemini = getProviderForModel(model) === 'gemini';
  const messages = await spec.messages(text);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CALL_TIMEOUT_MS);
  const start = performance.now();
  let ttft: number | null = null;
  let raw = '';
  let usage = { input: 0, output: 0, cached: 0 };
  let finish: string | null = null;
  let error: string | undefined;
  try {
    const stream = await providerFor(model).model.stream(messages, { signal: abort.signal });
    for await (const chunk of stream) {
      const piece = typeof chunk.content === 'string' ? chunk.content : Array.isArray(chunk.content) ? chunk.content.map((c: { text?: string }) => c.text ?? '').join('') : '';
      if (piece && ttft === null) ttft = performance.now() - start;
      raw += piece;
      const u = chunk.usage_metadata;
      // OpenRouter sends the totals once, on the last chunk. The Gemini client reports each chunk's own
      // output tokens, so those are added up.
      if (u && gemini) usage = { input: Math.max(usage.input, u.input_tokens ?? 0), output: usage.output + (u.output_tokens ?? 0), cached: usage.cached };
      else if (u) usage = { input: u.input_tokens ?? usage.input, output: u.output_tokens ?? usage.output, cached: u.input_token_details?.cache_read ?? usage.cached };
      const fr = chunk.response_metadata?.finish_reason ?? chunk.response_metadata?.finishReason;
      if (fr) finish = String(fr);
    }
  } catch (err) {
    error = (err as Error).message.slice(0, 200);
  } finally {
    clearTimeout(timer);
  }
  const totalMs = performance.now() - start;
  const costUsd = calculateCostUsd(model, usage.input, usage.output, usage.cached);
  addSpend(costUsd);
  const truncated = finish === 'length' || finish === 'MAX_TOKENS';
  const ok = !error && spec.valid(raw, text);
  // Benchmark text only (never user text): the start of a refused reply, to see why.
  if (!ok && DEBUG) console.log(`[debug] ${spec.id} ${model} refused (${finish ?? error}): ${raw.slice(0, 300).replace(/\n/g, ' ')}`);
  return {
    raw,
    rec: {
      model, provider: getProviderForModel(model) ?? 'openrouter', ok, truncated, error,
      ttftMs: ttft === null ? null : Math.round(ttft), totalMs: Math.round(totalMs),
      inputTokens: usage.input, outputTokens: usage.output, cachedTokens: usage.cached, costUsd,
      finishReason: finish, inputChars: text.length, outputChars: raw.length,
    },
  };
}

// ── Quality ─────────────────────────────────────────────────────────────────────────────────────────────
function tokens(s: string, lang: 'en' | 'bo'): string[] {
  return lang === 'bo' ? s.split(/(?<=[་།༎])|\s+/).filter(Boolean) : s.split(/\s+/).filter(Boolean);
}
/** Insertions + deletions to turn a into b (token level, LCS). */
function editDistance(a: string[], b: string[]): number {
  let prev = new Int32Array(b.length + 1);
  let cur = new Int32Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    [prev, cur] = [cur, prev];
  }
  return a.length + b.length - 2 * prev[b.length];
}
/** Share of the distance input→expected the answer removed (1 = every expected fix, nothing else). */
function errorReduction(input: string, output: string, expected: string, lang: 'en' | 'bo'): number {
  const before = editDistance(tokens(input, lang), tokens(expected, lang));
  const after = editDistance(tokens(output, lang), tokens(expected, lang));
  return before === 0 ? 0 : 1 - after / before;
}
/** chrF (character 1–6-grams, beta 2), whitespace removed. */
function chrF(hyp: string, ref: string): number {
  const h = hyp.replace(/\s+/g, '');
  const r = ref.replace(/\s+/g, '');
  let p = 0; let rc = 0; let n = 0;
  for (let k = 1; k <= 6; k++) {
    const grams = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i + k <= s.length; i++) { const g = s.slice(i, i + k); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
    const hg = grams(h); const rg = grams(r);
    let match = 0; let ht = 0; let rt = 0;
    for (const [, c] of hg) ht += c;
    for (const [g, c] of rg) { rt += c; match += Math.min(c, hg.get(g) ?? 0); }
    if (ht && rt) { p += match / ht; rc += match / rt; n++; }
  }
  if (!n) return 0;
  p /= n; rc /= n;
  return p + rc === 0 ? 0 : (100 * 5 * p * rc) / (4 * p + rc);
}

function quality(spec: TaskSpec, doc: Doc, output: string): number | null {
  if (!doc.expected || !output) return null;
  if (spec.task === 'grammar') return Number(errorReduction(doc.text, output, doc.expected, spec.textLang).toFixed(4));
  if (spec.task === 'translation') return Number(chrF(output, doc.expected).toFixed(2));
  return null;
}

// ── Runs ────────────────────────────────────────────────────────────────────────────────────────────────
const CALLS = join(OUT, 'calls.jsonl');
const RUNS_FILE = join(OUT, 'runs.jsonl');
const WORD_LENGTHS = [50, 100, 250, 500, 1000, 2000, 5000];

function docFor(spec: TaskSpec, words: number): Doc {
  const n = spec.textLang === 'bo' ? Math.round(words * SYLLABLES_PER_WORD) : words;
  return buildDoc(units(spec.source), n, spec.perParagraph);
}

interface RunResult {
  plan: string; task: string; words: number; units: number; chars: number; mode: 'whole' | 'chunked';
  chunkWords?: number; concurrency?: number; chunks: number; run: number;
  wallMs: number; firstTokenMs: number | null; firstChunkMs: number | null; slowestChunkMs: number | null;
  ok: boolean; okCalls: number; truncatedCalls: number; inputTokens: number; outputTokens: number; costUsd: number;
  model: string; quality: number | null;
}

/** Raw replies (benchmark text only), so a run can be scored again without new calls. */
function saveOutput(entry: Record<string, unknown>): void {
  mkdirSync(join(OUT, 'outputs'), { recursive: true });
  appendFileSync(join(OUT, 'outputs', `${entry.plan as string}.jsonl`), JSON.stringify(entry) + '\n');
}

async function runWhole(spec: TaskSpec, words: number, run: number, plan: string): Promise<RunResult> {
  const doc = docFor(spec, words);
  const { rec, raw } = await callModel(spec, doc.text);
  saveOutput({ plan, task: spec.id, words, mode: 'whole', run, ok: rec.ok, raw });
  appendFileSync(CALLS, JSON.stringify({ plan, task: spec.id, words, mode: 'whole', run, ...rec }) + '\n');
  return {
    plan, task: spec.id, words, units: doc.units, chars: doc.text.length, mode: 'whole', chunks: 1, run,
    wallMs: rec.totalMs, firstTokenMs: rec.ttftMs, firstChunkMs: rec.totalMs, slowestChunkMs: rec.totalMs,
    ok: rec.ok, okCalls: rec.ok ? 1 : 0, truncatedCalls: rec.truncated ? 1 : 0,
    inputTokens: rec.inputTokens, outputTokens: rec.outputTokens, costUsd: rec.costUsd, model: rec.model,
    quality: rec.ok ? quality(spec, doc, spec.outputText(raw)) : null,
  };
}

async function runChunked(spec: TaskSpec, words: number, chunkWords: number, concurrency: number, run: number, plan: string): Promise<RunResult> {
  const doc = docFor(spec, words);
  const maxUnits = spec.textLang === 'bo' ? Math.round(chunkWords * SYLLABLES_PER_WORD) : chunkWords;
  const chunks = splitIntoChunks(doc.text, { maxUnits });
  const start = performance.now();
  let firstToken: number | null = null;
  let firstChunk: number | null = null;
  const recs = await mapWithLimit(chunks, concurrency, async (c, index) => {
    const edges = chunkEdges(c.text);
    const callStart = performance.now() - start;
    const { rec, raw } = await callModel(spec, edges.core);
    const doneAt = performance.now() - start;
    saveOutput({ plan, task: spec.id, words, mode: 'chunked', chunkWords, concurrency, run, chunk: index, ok: rec.ok, raw });
    if (rec.ttftMs !== null && (firstToken === null || callStart + rec.ttftMs < firstToken)) firstToken = callStart + rec.ttftMs;
    if (rec.ok && (firstChunk === null || doneAt < firstChunk)) firstChunk = doneAt;
    appendFileSync(CALLS, JSON.stringify({ plan, task: spec.id, words, mode: 'chunked', chunkWords, concurrency, run, chunk: index, chunkUnits: c.units, ...rec }) + '\n');
    return { rec, out: edges.lead + (rec.ok ? spec.outputText(raw) : edges.core) + edges.trail };
  });
  const wallMs = Math.round(performance.now() - start);
  const allOk = recs.every((r) => r.rec.ok);
  const sum = (f: (r: CallRecord) => number) => recs.reduce((a, r) => a + f(r.rec), 0);
  return {
    plan, task: spec.id, words, units: doc.units, chars: doc.text.length, mode: 'chunked', chunkWords, concurrency,
    chunks: chunks.length, run, wallMs,
    firstTokenMs: firstToken === null ? null : Math.round(firstToken), firstChunkMs: firstChunk === null ? null : Math.round(firstChunk),
    slowestChunkMs: Math.max(...recs.map((r) => r.rec.totalMs)),
    ok: allOk, okCalls: recs.filter((r) => r.rec.ok).length, truncatedCalls: recs.filter((r) => r.rec.truncated).length,
    inputTokens: sum((r) => r.inputTokens), outputTokens: sum((r) => r.outputTokens), costUsd: sum((r) => r.costUsd),
    model: recs[0]?.rec.model ?? modelFor(spec), quality: quality(spec, doc, recs.map((r) => r.out).join('')),
  };
}

/** Run jobs with a few at once, writing each result as it comes; stop cleanly at the budget. */
async function runJobs(jobs: Array<() => Promise<RunResult | null>>): Promise<void> {
  let stop = false;
  await mapWithLimit(jobs, PARALLEL_CELLS, async (job) => {
    if (stop) return;
    try {
      const r = await job();
      if (!r) return;
      appendFileSync(RUNS_FILE, JSON.stringify(r) + '\n');
      console.log(`${r.task} ${r.words}w ${r.mode}${r.chunkWords ? ` ${r.chunkWords}w×c${r.concurrency} (${r.chunks})` : ''} run${r.run}: ` +
        `${(r.wallMs / 1000).toFixed(2)} s, first token ${r.firstTokenMs ?? '-'} ms, first chunk ${r.firstChunkMs ?? '-'} ms, ` +
        `ok ${r.ok} (trunc ${r.truncatedCalls}), out ${r.outputTokens} tok, q ${r.quality ?? '-'}, spent $${spend.usd.toFixed(4)}`);
    } catch (err) {
      if (err instanceof BudgetReached) { stop = true; console.log(err.message); return; }
      throw err;
    }
  });
}

const selected = TASKS.filter((t) => !ONLY || ONLY.includes(t.id));

async function main(): Promise<void> {
  console.log(`plan ${PLAN}, out ${OUT}, budget $${BUDGET} (spent so far $${spend.usd.toFixed(4)})`);
  console.log('models:', Object.fromEntries(selected.map((s) => [s.id, modelFor(s)])));
  const jobs: Array<() => Promise<RunResult | null>> = [];
  // One short call per model first: the first call pays for the connection, which is not what is measured.
  for (const s of selected) {
    const { rec } = await callModel(s, docFor(s, 20).text);
    console.log(`warm-up ${s.id} (${rec.model}): ${rec.totalMs} ms`);
  }
  if (PLAN === 'smoke') {
    for (const s of selected) jobs.push(() => runWhole(s, 50, 1, 'smoke'));
  } else if (PLAN === 'whole') {
    // Runs interleaved (run 1 of every cell first), so a slow minute on a host is spread over the cells.
    // A cell whose first run hit the output cap or the time limit is not repeated: it fails the same way.
    const capped = new Set<string>();
    for (let run = 1; run <= RUNS; run++) {
      for (const s of selected) {
        for (const words of WORD_LENGTHS) {
          const cell = `${s.id}:${words}`;
          jobs.push(async () => {
            if (run > 1 && capped.has(cell)) return null;
            const r = await runWhole(s, words, run, 'whole');
            if (r.truncatedCalls || r.wallMs >= CALL_TIMEOUT_MS - 1000) capped.add(cell);
            return r;
          });
        }
      }
    }
  } else if (PLAN === 'chunked') {
    for (let run = 1; run <= RUNS; run++) {
      for (const s of selected.filter((t) => t.chunkable)) {
        for (const words of [5000, 2000]) {
          for (const chunkWords of s.chunkWords ?? [150, 300, 600]) {
            for (const conc of [4, 8]) jobs.push(() => runChunked(s, words, chunkWords, conc, run, 'chunked'));
          }
        }
      }
    }
  } else if (PLAN === 'quality') {
    for (let run = 1; run <= RUNS; run++) {
      for (const s of selected.filter((t) => t.qualityWords)) {
        const qWords = Number(args.get('words') ?? s.qualityWords);
        jobs.push(() => runWhole(s, qWords, run, 'quality'));
        for (const chunkWords of (s.chunkWords ?? [150, 300]).slice(0, 2)) jobs.push(() => runChunked(s, qWords, chunkWords, 8, run, 'quality'));
      }
    }
  } else {
    throw new Error(`unknown plan ${PLAN}`);
  }
  await runJobs(jobs);
  console.log(`done: spent $${spend.usd.toFixed(4)} in ${spend.calls} calls (all runs in ${OUT})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
