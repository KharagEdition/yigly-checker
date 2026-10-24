#!/usr/bin/env node
// Builds results/<run>/charts.html from summary.json: one self-contained page
// (no external scripts) with a tab per task (Overall, Grammar, Tone, Humanize).
// Each tab: ranking by combined score (judge + auto shown), quality vs cost,
// quality vs speed, judge vs auto, criteria heatmap, quality by text length,
// answer time, cost, and a sortable table of every number.
//
//   node benchmark/scripts/charts.mjs --run <name>

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runDir } from './lib/paths.mjs';

const args = process.argv.slice(2);
const RUN = args.includes('--run') ? args[args.indexOf('--run') + 1] : null;
if (!RUN) {
  console.error('usage: charts.mjs --run <name>');
  process.exit(1);
}
const dir = runDir(RUN);
if (!existsSync(join(dir, 'summary.json'))) {
  console.error(`no summary.json in ${dir}; run report.mjs first`);
  process.exit(1);
}
const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

const NAMES = {
  G1: 'Exact fix', G2: 'Errors found', G3: 'No wrong edits', G4: 'Clean text untouched', G6: 'Language & orthography', G7: 'Minimal edit',
  T3: 'chrF', T4: 'Facts kept', T5: 'Language & script', N3: 'Facts kept', N5: 'Language lock', N6: 'Length fit',
  H2: 'AI phrases removed', H4: 'Facts kept', H6: 'Language lock', H7: 'Length',
  JG1: 'Errors fixed', JG2: 'No harm', JG3: 'Meaning & voice', JG4: 'Final quality',
  JT1: 'Tone match', JT2: 'Meaning & facts', JT3: 'Fluency', JT4: 'Fit for purpose',
  JH1: 'Naturalness', JH2: 'AI patterns gone', JH3: 'Meaning & facts', JH4: 'Voice match', JH5: 'Restraint',
  T1: 'Adequacy', T2: 'Fluency', T6: 'Register',
};
const TITLES = { grammar: 'Grammar', translation: 'Translation', tone: 'Tone', humanize: 'Humanize' };

const models = Object.entries(summary.models).map(([id, e]) => {
  const meta = manifest.models.find((m) => m.id === id) ?? {};
  return {
    id,
    short: id.split('/').pop(),
    maker: meta.maker ?? '',
    production: /PRODUCTION/i.test(meta.note ?? ''),
    overall: e.overall,
    tasks: e.tasks,
    buckets: e.by_bucket,
    speed: e.speed,
    cost_1k: e.cost.per_1k_requests_usd,
    usage: e.usage,
  };
});

const data = {
  run: RUN,
  generated: summary.generated_at,
  judge: summary.judge,
  weights: summary.weights,
  tasks: summary.tasks,
  titles: TITLES,
  names: NAMES,
  models,
  datasets: manifest.datasets.map((d) => ({ key: d.key, count: d.count })),
};

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Benchmark Charts — ${RUN}</title>
<style>
:root {
  color-scheme: light;
  --page: #f9f9f7; --surface: #fcfcfb; --ink: #0b0b0b; --ink-2: #52514e; --muted: #898781;
  --grid: #e1e0d9; --axis: #c3c2b7; --border: rgba(11,11,11,0.10);
  --accent: #2a78d6; --accent-ring: #fcfcfb; --dim: #b9b8b1; --prod: #eb6834; --judge: #0b0b0b;
  --seq-0: #f0efec; --seq-1: #cde2fb; --seq-2: #9ec5f4; --seq-3: #6da7ec; --seq-4: #3987e5; --seq-5: #256abf; --seq-6: #184f95; --seq-7: #0d366b;
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) {
    color-scheme: dark;
    --page: #0d0d0d; --surface: #1a1a19; --ink: #f0efec; --ink-2: #c3c2b7; --muted: #898781;
    --grid: #2c2c2a; --axis: #383835; --border: rgba(255,255,255,0.10);
    --accent: #3987e5; --accent-ring: #1a1a19; --dim: #5a5955; --prod: #d95926; --judge: #f0efec;
    --seq-0: #2c2c2a; --seq-1: #104281; --seq-2: #184f95; --seq-3: #1c5cab; --seq-4: #256abf; --seq-5: #2a78d6; --seq-6: #5598e7; --seq-7: #9ec5f4;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --page: #0d0d0d; --surface: #1a1a19; --ink: #f0efec; --ink-2: #c3c2b7; --muted: #898781;
  --grid: #2c2c2a; --axis: #383835; --border: rgba(255,255,255,0.10);
  --accent: #3987e5; --accent-ring: #1a1a19; --dim: #5a5955; --prod: #d95926; --judge: #f0efec;
  --seq-0: #2c2c2a; --seq-1: #104281; --seq-2: #184f95; --seq-3: #1c5cab; --seq-4: #256abf; --seq-5: #2a78d6; --seq-6: #5598e7; --seq-7: #9ec5f4;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 1120px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { font-size: 24px; margin: 0 0 4px; }
h2 { font-size: 17px; margin: 0 0 4px; }
p.sub, .note { color: var(--ink-2); margin: 0 0 12px; }
.note { font-size: 12.5px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin: 16px 0; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; }
.grid2 > .card { margin: 0; min-width: 0; }
@media (max-width: 820px) { .grid2 { grid-template-columns: 1fr; } }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
@media (max-width: 820px) { .kpis { grid-template-columns: repeat(2, 1fr); } }
.kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
.kpi .label { color: var(--ink-2); font-size: 12.5px; }
.kpi .value { font-size: 26px; font-weight: 650; margin: 2px 0; }
.kpi .who { color: var(--ink-2); font-size: 12.5px; overflow-wrap: anywhere; }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 4px; }
.tabs button { background: var(--surface); border: 1px solid var(--border); color: var(--ink-2); border-radius: 999px; padding: 7px 16px; font: inherit; cursor: pointer; }
.tabs button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
svg text { fill: var(--ink-2); font-size: 11px; font-family: inherit; }
svg .tick text { fill: var(--muted); font-variant-numeric: tabular-nums; }
svg .gridline { stroke: var(--grid); stroke-width: 1; }
svg .axisline { stroke: var(--axis); stroke-width: 1; }
svg .lbl { fill: var(--ink); font-size: 11px; }
svg .axis-title { fill: var(--ink-2); font-size: 11.5px; }
.legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12.5px; color: var(--ink-2); margin: 4px 0 8px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }
.legend i.bar { width: 14px; height: 8px; border-radius: 2px; vertical-align: 0; }
.legend i.tick { width: 3px; height: 12px; border-radius: 1px; background: var(--judge); vertical-align: -2px; }
.legend i.ring { background: transparent; border: 2px solid var(--ink-2); width: 8px; height: 8px; }
.tip { position: fixed; pointer-events: none; background: var(--surface); color: var(--ink); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 12.5px; box-shadow: 0 4px 16px rgba(0,0,0,.12); display: none; z-index: 10; max-width: 300px; }
.tip b { display: block; margin-bottom: 2px; }
.tip span { color: var(--ink-2); }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
th, td { padding: 6px 8px; border-bottom: 1px solid var(--grid); text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
th { color: var(--ink-2); font-weight: 600; cursor: pointer; user-select: none; }
th:first-child, td:first-child { text-align: left; }
tr.prod td:first-child::after { content: " · production"; color: var(--ink-2); }
.flow { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
@media (max-width: 820px) { .flow { grid-template-columns: 1fr; } }
.step { border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
.step .n { color: var(--accent); font-weight: 700; font-size: 12px; }
.step h3 { font-size: 14px; margin: 2px 0 4px; }
.step p { margin: 0; color: var(--ink-2); font-size: 12.5px; }
.formula { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 8px 0 0; }
.formula .box { border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px; }
.formula .box b { display: block; font-size: 15px; }
.formula .op { color: var(--muted); font-size: 18px; }
.pending { color: var(--ink-2); font-size: 12.5px; border-left: 3px solid var(--axis); padding-left: 10px; margin: 8px 0 0; }
button.toggle { background: none; border: 1px solid var(--border); color: var(--ink-2); border-radius: 8px; padding: 4px 10px; font: inherit; font-size: 12.5px; cursor: pointer; float: right; }
</style>
</head>
<body>
<main>
  <button class="toggle" id="theme">Theme</button>
  <h1>Benchmark charts</h1>
  <p class="sub" id="meta"></p>
  <div id="pending"></div>
  <div class="tabs" id="tabs" role="group" aria-label="Task"></div>
  <div class="kpis" id="kpis"></div>

  <section class="card">
    <h2 id="t-rank">Ranking</h2>
    <p class="note">Bar = combined score (70% judge + 30% automatic), 0–100. The dark tick marks the judge score and the ring the automatic score, so you can see where the two disagree.</p>
    <div class="legend"><span><i class="bar" style="background:var(--accent)"></i>Combined</span><span><i class="tick"></i>Judge</span><span><i class="ring"></i>Automatic</span><span><i class="bar" style="background:var(--prod)"></i>Production model</span></div>
    <div id="c-rank"></div>
  </section>

  <div class="grid2">
    <section class="card">
      <h2>Score vs cost</h2>
      <p class="note">Up and to the left is better. Blue = best value: no other model is both cheaper and better. Cost axis is logarithmic.</p>
      <div class="legend"><span><i style="background:var(--accent)"></i>Best value</span><span><i style="background:var(--dim)"></i>Other models</span><span><i style="background:var(--prod)"></i>Production</span></div>
      <div id="c-cost"></div>
    </section>
    <section class="card">
      <h2>Score vs speed</h2>
      <p class="note">Up and to the left is better. Speed = typical (median) time to the full answer.</p>
      <div class="legend"><span><i style="background:var(--accent)"></i>Best trade-off</span><span><i style="background:var(--dim)"></i>Other models</span><span><i style="background:var(--prod)"></i>Production</span></div>
      <div id="c-speed"></div>
    </section>
  </div>

  <section class="card">
    <h2>Judge vs automatic</h2>
    <p class="note">Each dot is a model. On the dashed line the two scores agree. Above it the judge rates the model higher than the automatic checks do (for example it accepts a valid alternative fix); below it, lower (for example it hears a flat tone that the checks cannot).</p>
    <div id="c-agree"></div>
  </section>

  <section class="card">
    <h2 id="t-heat">Score by criterion</h2>
    <p class="note" id="n-heat">Average per criterion, 0–100. Darker = better.</p>
    <div class="scroll" id="c-heat"></div>
  </section>

  <div class="grid2">
    <section class="card">
      <h2>Combined score by text length</h2>
      <p class="note">Short &lt; 100 characters, medium 100–400, long &gt; 400. Long texts are where checkers slip.</p>
      <div class="scroll" id="c-len"></div>
    </section>
    <section class="card">
      <h2>Answer time: typical and slow</h2>
      <p class="note">Dot = median; line end = slowest 10% (p90). A long line means unpredictable waits.</p>
      <div id="c-lat"></div>
    </section>
  </div>

  <section class="card">
    <h2>Cost per 1,000 requests</h2>
    <p class="note">Measured: what OpenRouter billed, or reported tokens × list price for vendor APIs.</p>
    <div id="c-costbar"></div>
  </section>

  <section class="card">
    <h2>All numbers</h2>
    <p class="note">Click a column header to sort.</p>
    <div class="scroll" id="c-table"></div>
  </section>

  <section class="card">
    <h2>How the benchmark works</h2>
    <div class="flow">
      <div class="step"><div class="n">1</div><h3>Test cases</h3><p>Fixed sets per task and language, 30% short / 40% medium / 30% long. Every model gets the same cases.</p></div>
      <div class="step"><div class="n">2</div><h3>Run</h3><p>30–50 parallel workers send each case through the app's real prompts. One pinned host per model. Answer, time, tokens and cost are saved.</p></div>
      <div class="step"><div class="n">3</div><h3>Automatic score</h3><p>Code checks what it can: exact fix, errors found, wrong edits, facts kept, AI phrases removed, length, script.</p></div>
      <div class="step"><div class="n">4</div><h3>Judge score</h3><p>Claude reads every answer (model names hidden, order shuffled) and scores meaning, tone, naturalness and more, with a reason.</p></div>
      <div class="step"><div class="n">5</div><h3>Combined</h3><p>70% judge + 30% automatic ranks the models, per task and overall.</p></div>
    </div>
    <div class="formula">
      <div class="box"><b>Judge</b>reads for meaning and context</div><span class="op">× 70% +</span>
      <div class="box"><b>Automatic</b>measures what code can</div><span class="op">× 30% =</span>
      <div class="box"><b>Combined</b>decides the ranking</div>
      <span class="op" style="font-size:12.5px">Overall = grammar, tone and humanize averaged equally.</span>
    </div>
  </section>
</main>
<div class="tip" id="tip"></div>
<script>
const DATA = ${JSON.stringify(data)};
const TASKS = DATA.tasks;
const f1 = (v) => (v == null || Number.isNaN(v) ? '–' : v.toFixed(1));
const f2 = (v) => (v == null || !isFinite(v) ? '–' : v.toFixed(2));
const money = (v) => (v == null ? '–' : '$' + (v < 0.1 ? v.toFixed(3) : v.toFixed(2)));
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
const tip = document.getElementById('tip');
function showTip(ev, html) { tip.innerHTML = html; tip.style.display = 'block'; const x = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8); const y = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8); tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
function hideTip() { tip.style.display = 'none'; }
function hover(node, html) { node.addEventListener('mousemove', (e) => showTip(e, html)); node.addEventListener('mouseleave', hideTip); }

// ---------- the current view: 'overall' or a task ----------
let view = 'overall';
const anyJudged = DATA.models.some((m) => m.overall.combined != null);
const scoreOf = (m) => {
  const o = view === 'overall' ? m.overall : m.tasks[view];
  if (!o) return { combined: null, judge: null, auto: null };
  // Before judging, fall back to the automatic score so the charts still work.
  return { combined: anyJudged ? o.combined : o.auto, judge: o.judge, auto: o.auto };
};
const spd = (m) => (view === 'overall' ? m.speed.median_ms : m.tasks[view]?.median_ms) / 1000;
const p90 = (m) => (view === 'overall' ? m.speed.p90_ms : m.tasks[view]?.p90_ms) / 1000;
const cst = (m) => (view === 'overall' ? m.cost_1k : m.tasks[view]?.cost_per_1k_usd);
const bkt = (m, b) => { const o = view === 'overall' ? m.buckets[b] : m.tasks[view]?.by_bucket[b]; return o ? (anyJudged ? o.combined : o.auto) : null; };
const failedOf = (m) => (view === 'overall' ? m.overall.failed : m.tasks[view]?.failed ?? 0);
const live = () => DATA.models.filter((m) => scoreOf(m).combined != null && spd(m) > 0 && cst(m) > 0);
const tipFor = (m) => { const s = scoreOf(m); return '<b>' + m.id + '</b><span>Combined ' + f1(s.combined) + ' (judge ' + f1(s.judge) + ', auto ' + f1(s.auto) + ')<br>' + f2(spd(m)) + ' s median · ' + money(cst(m)) + ' / 1k req</span>'; };

// ---------- header ----------
const totalPending = DATA.models.reduce((s, m) => s + m.overall.pending_cases, 0);
document.getElementById('meta').textContent = 'Run ' + DATA.run + ' · ' + DATA.models.length + ' models · ' + DATA.datasets.map((d) => d.key + ' (' + d.count + ')').join(', ') + ' · judge: ' + DATA.judge + ' · generated ' + DATA.generated.slice(0, 16).replace('T', ' ');
document.getElementById('pending').innerHTML = !anyJudged
  ? '<p class="pending">Judging has not run yet: every chart below shows the automatic score only.</p>'
  : totalPending ? '<p class="pending">Judging is incomplete: ' + totalPending.toLocaleString() + ' answers are not judged yet. Judge and combined scores average the judged answers only.</p>' : '';

// ---------- tabs ----------
const tabs = document.getElementById('tabs');
const tabList = [['overall', 'Overall'], ...TASKS.map((t) => [t, DATA.titles[t]])];
tabList.forEach(([k, label]) => { const b = document.createElement('button'); b.textContent = label; b.dataset.k = k; b.setAttribute('aria-pressed', k === view); b.addEventListener('click', () => { view = k; tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.k === view)); drawAll(); }); tabs.appendChild(b); });

// ---------- Pareto frontier (lower x, higher y) ----------
function frontier(ms, xf, yf) {
  const s = [...ms].sort((a, b) => xf(a) - xf(b) || yf(b) - yf(a));
  const out = new Set(); let best = -Infinity;
  for (const m of s) if (yf(m) > best) { out.add(m.id); best = yf(m); }
  return out;
}

// ---------- scatter ----------
function scatter(target, ms, { xf, yf, log = false, fmt, xtitle, ytitle, front = true, diagonal = false, labelIds = null }) {
  const host = document.getElementById(target); host.innerHTML = '';
  const W = Math.max(300, host.clientWidth), H = Math.round(Math.min(380, Math.max(280, W * 0.68))), L = 44, R = 16, T = 12, B = 40;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': ytitle + ' vs ' + xtitle });
  const xs = ms.map(xf).filter((v) => v > 0);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  const tx = log ? (v) => Math.log10(v) : (v) => v;
  if (log) { x0 = Math.pow(10, Math.floor(Math.log10(x0) * 2) / 2); x1 = Math.pow(10, Math.ceil(Math.log10(x1) * 2) / 2); }
  else if (diagonal) { x0 = Math.max(0, Math.floor((Math.min(...xs, ...ms.map(yf)) - 5) / 10) * 10); x1 = Math.min(100, Math.ceil((Math.max(...xs, ...ms.map(yf)) + 2) / 5) * 5); }
  else { x0 = 0; x1 = Math.ceil(x1 * 1.1 * 2) / 2; }
  const ys = ms.map(yf);
  const y0 = diagonal ? x0 : Math.max(0, Math.floor((Math.min(...ys) - 5) / 10) * 10), y1 = diagonal ? x1 : Math.min(100, Math.ceil((Math.max(...ys) + 3) / 10) * 10);
  const X = (v) => L + ((tx(v) - tx(x0)) / (tx(x1) - tx(x0))) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const gy = el('g', { class: 'tick' }, svg);
  const ystep = y1 - y0 > 40 ? 10 : 5;
  for (let v = y0; v <= y1; v += ystep) { el('line', { class: 'gridline', x1: L, x2: W - R, y1: Y(v), y2: Y(v) }, gy); el('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }, gy).textContent = v; }
  const ticks = log ? (W < 420 ? [0.001, 0.01, 0.1, 1, 10] : [0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 3, 10]).filter((v) => v >= x0 && v <= x1) : ((n) => Array.from({ length: n }, (_, i) => +(x0 + ((x1 - x0) * i) / (n - 1)).toFixed(1)))(W < 420 ? 4 : 6);
  for (const v of ticks) el('text', { x: X(v), y: H - B + 16, 'text-anchor': 'middle' }, gy).textContent = fmt(v);
  el('line', { class: 'axisline', x1: L, x2: W - R, y1: H - B, y2: H - B }, svg);
  if (diagonal) el('line', { x1: X(x0), y1: Y(y0), x2: X(x1), y2: Y(y1), stroke: 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, svg);
  el('text', { class: 'axis-title', x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, svg).textContent = xtitle;
  el('text', { class: 'axis-title', x: 12, y: T + 4, transform: 'rotate(-90 12 ' + (T + 4) + ')', 'text-anchor': 'end' }, svg).textContent = ytitle;
  const fr = front ? frontier(ms, xf, yf) : new Set();
  const fpts = ms.filter((m) => fr.has(m.id)).sort((a, b) => xf(a) - xf(b));
  if (fpts.length > 1) el('polyline', { points: fpts.map((m) => X(xf(m)) + ',' + Y(yf(m))).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', opacity: 0.45 }, svg);
  const order = [...ms].sort((a, b) => (fr.has(a.id) ? 1 : 0) - (fr.has(b.id) ? 1 : 0));
  const placed = [];
  for (const m of order) {
    const cx = X(xf(m)), cy = Y(yf(m));
    const color = m.production ? 'var(--prod)' : fr.has(m.id) || (labelIds && labelIds.has(m.id) && !front) ? 'var(--accent)' : 'var(--dim)';
    el('circle', { cx, cy, r: 6, fill: color, stroke: 'var(--accent-ring)', 'stroke-width': 2 }, svg);
    hover(el('circle', { cx, cy, r: 13, fill: 'transparent' }, svg), tipFor(m));
  }
  // Labels for the highlighted points, placed after every dot exists so they avoid dots and each other.
  const dots = ms.map((m) => ({ x: X(xf(m)), y: Y(yf(m)) }));
  const hitsBox = (b) => placed.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0) || dots.some((d) => d.x > b.x0 - 5 && d.x < b.x1 + 5 && d.y > b.y0 - 5 && d.y < b.y1 + 5);
  const inside = (b) => b.x0 >= L && b.x1 <= W - 2 && b.y0 >= 0 && b.y1 <= H - B;
  const labelled = ms.filter((m) => (labelIds ? labelIds.has(m.id) : fr.has(m.id)) || m.production);
  for (const m of labelled) {
    const cx = X(xf(m)), cy = Y(yf(m)), tw = m.short.length * 6.2 + 4, th = 12;
    let best = null;
    for (let step = 0; step < 6 && !best; step++) {
      const d = 8 + step * 12;
      for (const [bx, by] of [[cx + d, cy - th / 2], [cx - d - tw, cy - th / 2], [cx - tw / 2, cy - d - th], [cx - tw / 2, cy + d], [cx + d, cy - d - th], [cx - d - tw, cy + d]]) {
        const b = { x0: bx, y0: by, x1: bx + tw, y1: by + th };
        if (inside(b) && !hitsBox(b)) { best = b; break; }
      }
    }
    if (!best) continue;
    placed.push(best);
    if (Math.hypot((best.x0 + best.x1) / 2 - cx, (best.y0 + best.y1) / 2 - cy) > 22) el('line', { x1: cx, y1: cy, x2: Math.max(best.x0, Math.min(cx, best.x1)), y2: cy < best.y0 ? best.y0 : best.y1, stroke: 'var(--axis)', 'stroke-width': 1 }, svg);
    el('text', { class: 'lbl', x: (best.x0 + best.x1) / 2, y: best.y1 - 2, 'text-anchor': 'middle' }, svg).textContent = m.short;
  }
  host.appendChild(svg);
}

// ---------- ranking: bar = combined, tick = judge, ring = auto ----------
function ranking(target, ms) {
  const host = document.getElementById(target); host.innerHTML = '';
  const rows = [...ms].sort((a, b) => scoreOf(b).combined - scoreOf(a).combined);
  const W = Math.max(300, host.clientWidth), rowH = 26, L = W < 520 ? 140 : 200, R = W < 520 ? 100 : 150, H = rows.length * rowH + 28;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Ranking by combined score' });
  const S = (v) => ((W - L - R) * v) / 100;
  const g = el('g', { class: 'tick' }, svg);
  for (let v = 0; v <= 100; v += 25) { el('line', { class: 'gridline', x1: L + S(v), x2: L + S(v), y1: 0, y2: H - 22 }, g); el('text', { x: L + S(v), y: H - 6, 'text-anchor': 'middle' }, g).textContent = v; }
  rows.forEach((m, i) => {
    const y = 2 + i * rowH, s = scoreOf(m);
    el('text', { class: 'lbl', x: L - 8, y: y + 16, 'text-anchor': 'end' }, svg).textContent = (i + 1) + '. ' + m.short;
    const w = Math.max(2, S(s.combined));
    el('path', { d: 'M' + L + ',' + (y + 5) + 'h' + (w - 4) + 'a4,4 0 0 1 4,4v6a4,4 0 0 1 -4,4h-' + (w - 4) + 'z', fill: m.production ? 'var(--prod)' : 'var(--accent)' }, svg);
    if (s.judge != null) el('rect', { x: L + S(s.judge) - 1.5, y: y + 2, width: 3, height: rowH - 8, rx: 1, fill: 'var(--judge)' }, svg);
    if (s.auto != null) el('circle', { cx: L + S(s.auto), cy: y + 12, r: 4.5, fill: 'var(--surface)', stroke: 'var(--ink-2)', 'stroke-width': 2 }, svg);
    el('text', { x: W - R + 8, y: y + 16 }, svg).textContent = f1(s.combined) + (W >= 520 ? '   J ' + f1(s.judge) + ' · A ' + f1(s.auto) : '');
    hover(el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, svg), tipFor(m));
  });
  host.appendChild(svg);
}

// ---------- horizontal bars (cost) ----------
function hbars(target, rows, { value, fmt, max }) {
  const host = document.getElementById(target); host.innerHTML = '';
  const W = Math.max(300, host.clientWidth), rowH = 24, L = W < 520 ? 140 : 200, R = 60, H = rows.length * rowH + 8;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img' });
  const S = (v) => ((W - L - R) * v) / max;
  rows.forEach((m, i) => {
    const y = 4 + i * rowH;
    el('text', { class: 'lbl', x: L - 8, y: y + 15, 'text-anchor': 'end' }, svg).textContent = m.short;
    const v = value(m), w = Math.max(2, S(v));
    el('path', { d: 'M' + L + ',' + (y + 4) + 'h' + (w - 4) + 'a4,4 0 0 1 4,4v8a4,4 0 0 1 -4,4h-' + (w - 4) + 'z', fill: m.production ? 'var(--prod)' : 'var(--accent)' }, svg);
    el('text', { x: L + w + 6, y: y + 15 }, svg).textContent = fmt(v);
    hover(el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, svg), tipFor(m));
  });
  host.appendChild(svg);
}

// ---------- heatmap ----------
function heat(target, ms, cols, cell, colLabel, group) {
  const host = document.getElementById(target); host.innerHTML = '';
  const ranked = [...ms].sort((a, b) => scoreOf(b).combined - scoreOf(a).combined);
  const cw = 78, rh = 24, L = 170, T = group ? 70 : 34, W = L + cols.length * cw + 8, H = T + ranked.length * rh + 4;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', width: W, height: H, style: 'width:' + W + 'px;max-width:none' });
  if (group) {
    let j = 0;
    while (j < cols.length) {
      let k = j; while (k < cols.length && group(cols[k]) === group(cols[j])) k++;
      el('text', { class: 'lbl', x: L + ((j + k) / 2) * cw, y: 14, 'text-anchor': 'middle', style: 'font-weight:600' }, svg).textContent = group(cols[j]);
      el('line', { class: 'axisline', x1: L + j * cw + 4, x2: L + k * cw - 4, y1: 20, y2: 20 }, svg);
      j = k;
    }
  }
  cols.forEach((c, j) => { colLabel(c).forEach((t, li, a) => { el('text', { x: L + j * cw + cw / 2, y: T - 8 - (a.length - 1 - li) * 12, 'text-anchor': 'middle' }, svg).textContent = t; }); });
  ranked.forEach((m, i) => {
    const y = T + i * rh;
    el('text', { class: 'lbl', x: L - 8, y: y + 16, 'text-anchor': 'end' }, svg).textContent = m.short;
    cols.forEach((c, j) => {
      const v = cell(m, c), x = L + j * cw;
      const step = v == null ? null : Math.max(0, Math.min(7, Math.floor(v / 12.5)));
      el('rect', { x: x + 1, y: y + 1, width: cw - 2, height: rh - 2, rx: 3, fill: step == null ? 'var(--seq-0)' : 'var(--seq-' + step + ')' }, svg);
      el('text', { x: x + cw / 2, y: y + 16, 'text-anchor': 'middle', style: 'fill:' + (step != null && step >= 4 ? '#fff' : 'var(--ink)') + ';font-variant-numeric:tabular-nums' }, svg).textContent = v == null ? '–' : v.toFixed(0);
      hover(el('rect', { x, y, width: cw, height: rh, fill: 'transparent' }, svg), '<b>' + m.id + '</b><span>' + colLabel(c).join(' ') + ': ' + (v == null ? 'not scored yet' : v.toFixed(1)) + '</span>');
    });
  });
  host.appendChild(svg);
}
const wrap2 = (t) => { if (t.length <= 12) return [t]; const i = t.lastIndexOf(' ', Math.ceil(t.length / 2) + 3); return i > 0 ? [t.slice(0, i), t.slice(i + 1)] : [t]; };

// ---------- latency dumbbell ----------
function latency(target, ms) {
  const host = document.getElementById(target); host.innerHTML = '';
  const rows = [...ms].sort((a, b) => spd(a) - spd(b));
  const W = Math.max(300, host.clientWidth), rowH = 22, L = W < 520 ? 130 : 170, R = 70, H = rows.length * rowH + 30;
  const max = Math.ceil(Math.max(...rows.map(p90)) + 0.5);
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Latency median and p90' });
  const X = (v) => L + ((W - L - R) * v) / max;
  const g = el('g', { class: 'tick' }, svg);
  for (let v = 0; v <= max; v += max > 8 ? 2 : 1) { el('line', { class: 'gridline', x1: X(v), x2: X(v), y1: 0, y2: H - 24 }, g); el('text', { x: X(v), y: H - 8, 'text-anchor': 'middle' }, g).textContent = v + ' s'; }
  rows.forEach((m, i) => {
    const y = 10 + i * rowH, c = m.production ? 'var(--prod)' : 'var(--accent)';
    el('text', { class: 'lbl', x: L - 8, y: y + 4, 'text-anchor': 'end' }, svg).textContent = m.short;
    el('line', { x1: X(spd(m)), x2: X(p90(m)), y1: y, y2: y, stroke: c, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.55 }, svg);
    el('circle', { cx: X(spd(m)), cy: y, r: 5, fill: c, stroke: 'var(--accent-ring)', 'stroke-width': 2 }, svg);
    el('text', { x: X(p90(m)) + 6, y: y + 4 }, svg).textContent = f1(spd(m)) + ' / ' + f1(p90(m));
    hover(el('rect', { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: 'transparent' }, svg), tipFor(m));
  });
  host.appendChild(svg);
}

// ---------- table ----------
let sortK = 1, sortDesc = true;
function table() {
  const host = document.getElementById('c-table');
  const cols = [
    ['Model', (m) => m.id, (m) => m.id],
    ['Combined', (m) => scoreOf(m).combined, (m) => f1(scoreOf(m).combined)],
    ['Judge', (m) => scoreOf(m).judge, (m) => f1(scoreOf(m).judge)],
    ['Auto', (m) => scoreOf(m).auto, (m) => f1(scoreOf(m).auto)],
    ...(view === 'overall' ? TASKS.map((t) => [DATA.titles[t], (m) => (anyJudged ? m.tasks[t]?.combined : m.tasks[t]?.auto), (m) => f1(anyJudged ? m.tasks[t]?.combined : m.tasks[t]?.auto)]) : []),
    ['Short', (m) => bkt(m, 'short'), (m) => f1(bkt(m, 'short'))],
    ['Medium', (m) => bkt(m, 'medium'), (m) => f1(bkt(m, 'medium'))],
    ['Long', (m) => bkt(m, 'long'), (m) => f1(bkt(m, 'long'))],
    ['Median s', (m) => spd(m), (m) => f2(spd(m))],
    ['p90 s', (m) => p90(m), (m) => f2(p90(m))],
    ['$ / 1k req', (m) => cst(m), (m) => money(cst(m))],
    ['Out tok/s', (m) => m.usage?.median_out_tokens_per_s, (m) => f1(m.usage?.median_out_tokens_per_s)],
    ['Avg out tokens', (m) => m.usage?.avg_out_tokens, (m) => f1(m.usage?.avg_out_tokens)],
    ['Reasoning %', (m) => m.usage?.reasoning_share, (m) => (m.usage?.reasoning_share == null ? '–' : (100 * m.usage.reasoning_share).toFixed(0) + '%')],
    ...(view === 'grammar' ? [['Clean text changed', (m) => m.tasks.grammar?.false_positive_rate, (m) => (m.tasks.grammar?.false_positive_rate == null ? '–' : (100 * m.tasks.grammar.false_positive_rate).toFixed(0) + '%')]] : []),
    ['Failed', (m) => failedOf(m), (m) => String(failedOf(m))],
  ];
  const lowerBetter = ['Median s', 'p90 s', '$ / 1k req', 'Failed', 'Clean text changed', 'Reasoning %', 'Avg out tokens'];
  if (sortK >= cols.length) sortK = 1;
  const rows = [...DATA.models].filter((m) => view === 'overall' || m.tasks[view]).sort((a, b) => { const va = cols[sortK][1](a), vb = cols[sortK][1](b); if (va == null) return 1; if (vb == null) return -1; return (va > vb ? 1 : va < vb ? -1 : 0) * (sortDesc ? -1 : 1); });
  host.innerHTML = '<table><thead><tr>' + cols.map((c, i) => '<th data-i="' + i + '">' + c[0] + (i === sortK ? (sortDesc ? ' ↓' : ' ↑') : '') + '</th>').join('') + '</tr></thead><tbody>' + rows.map((m) => '<tr' + (m.production ? ' class="prod"' : '') + '>' + cols.map((c) => '<td>' + c[2](m) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  host.querySelectorAll('th').forEach((th) => th.addEventListener('click', () => { const i = +th.dataset.i; if (i === sortK) sortDesc = !sortDesc; else { sortK = i; sortDesc = i !== 0 && !lowerBetter.includes(cols[i][0]); } table(); }));
}

// ---------- draw everything for the current view ----------
function drawAll() {
  const ms = live();
  const title = view === 'overall' ? 'Overall ranking (grammar, tone and humanize averaged equally)' : DATA.titles[view] + ' ranking';
  document.getElementById('t-rank').textContent = title;
  const sf = (m) => scoreOf(m).combined;
  // KPIs
  const best = [...ms].sort((a, b) => sf(b) - sf(a))[0];
  const cheap = [...ms].sort((a, b) => cst(a) - cst(b))[0];
  const fast = [...ms].sort((a, b) => spd(a) - spd(b))[0];
  const prod = ms.find((m) => m.production);
  const rankOfProd = prod ? [...ms].sort((a, b) => sf(b) - sf(a)).indexOf(prod) + 1 : null;
  const k = [
    ['Best ' + (view === 'overall' ? 'overall' : DATA.titles[view].toLowerCase()), f1(sf(best)), best.short],
    ['Cheapest', money(cst(cheap)), cheap.short + ' · per 1,000 requests'],
    ['Fastest', f2(spd(fast)) + ' s', fast.short + ' · median'],
    prod ? ['Production model', f1(sf(prod)), prod.short + ' · rank ' + rankOfProd + ' of ' + ms.length] : null,
  ].filter(Boolean);
  document.getElementById('kpis').innerHTML = k.map(([l, v, w]) => '<div class="kpi"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="who">' + w + '</div></div>').join('');

  ranking('c-rank', ms);
  scatter('c-cost', ms, { xf: cst, yf: sf, log: true, fmt: (v) => '$' + v, xtitle: 'Cost per 1,000 requests (USD, log scale)', ytitle: 'Combined score' });
  scatter('c-speed', ms, { xf: spd, yf: sf, fmt: (v) => v + ' s', xtitle: 'Median answer time (seconds)', ytitle: 'Combined score' });
  const gap = [...ms].filter((m) => scoreOf(m).judge != null).sort((a, b) => Math.abs(scoreOf(b).judge - scoreOf(b).auto) - Math.abs(scoreOf(a).judge - scoreOf(a).auto));
  const agreeMs = gap.length ? gap : [];
  document.getElementById('c-agree').innerHTML = '';
  if (agreeMs.length) scatter('c-agree', agreeMs, { xf: (m) => scoreOf(m).auto, yf: (m) => scoreOf(m).judge, fmt: (v) => v, xtitle: 'Automatic score', ytitle: 'Judge score', front: false, diagonal: true, labelIds: new Set(agreeMs.slice(0, 5).map((m) => m.id)) });
  else document.getElementById('c-agree').innerHTML = '<p class="note">Available once judging has run.</p>';

  // heatmap
  if (view === 'overall') {
    const cols = [...TASKS.map((t) => ({ k: 'task', t })), { k: 'judge' }, { k: 'auto' }];
    document.getElementById('t-heat').textContent = 'Combined score by task';
    document.getElementById('n-heat').textContent = 'Each task\\'s combined score, plus the overall judge and automatic scores. Darker = better.';
    heat('c-heat', ms, cols, (m, c) => (c.k === 'task' ? (anyJudged ? m.tasks[c.t]?.combined : m.tasks[c.t]?.auto) : c.k === 'judge' ? m.overall.judge : m.overall.auto), (c) => (c.k === 'task' ? [DATA.titles[c.t]] : c.k === 'judge' ? ['Judge', 'overall'] : ['Auto', 'overall']));
  } else {
    const cj = new Set(), ca = new Set();
    ms.forEach((m) => { Object.keys(m.tasks[view]?.criteria_judge ?? {}).forEach((c) => cj.add(c)); Object.keys(m.tasks[view]?.criteria_auto ?? {}).forEach((c) => ca.add(c)); });
    const cols = [...[...cj].map((c) => ({ c, g: 'Judge criteria' })), ...[...ca].filter((c) => c !== 'G4').map((c) => ({ c, g: 'Automatic checks' }))];
    document.getElementById('t-heat').textContent = DATA.titles[view] + ': score by criterion';
    document.getElementById('n-heat').textContent = 'Average per criterion, 0–100. Judge criteria come from reading the answers; automatic checks from code. Darker = better.' + (cj.size ? '' : ' Judge criteria appear once judging has run.');
    heat('c-heat', ms, cols, (m, col) => (m.tasks[view]?.criteria_judge[col.c] ?? m.tasks[view]?.criteria_auto[col.c] ?? null), (col) => [...wrap2(DATA.names[col.c] ?? col.c), col.c], (col) => col.g);
  }
  heat('c-len', ms, ['short', 'medium', 'long'], (m, b) => bkt(m, b), (b) => [b[0].toUpperCase() + b.slice(1)]);
  latency('c-lat', ms);
  hbars('c-costbar', [...ms].sort((a, b) => cst(a) - cst(b)), { value: cst, fmt: money, max: Math.max(...ms.map(cst)) * 1.05 });
  table();
}
drawAll();
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(drawAll, 150); });

document.getElementById('theme').addEventListener('click', () => {
  const r = document.documentElement; const dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = dark ? 'light' : 'dark';
});
</script>
</body>
</html>
`;
writeFileSync(join(dir, 'charts.html'), html);
console.log(`wrote ${join(dir, 'charts.html')} (${models.length} models, ${summary.tasks.length} tasks)`);
