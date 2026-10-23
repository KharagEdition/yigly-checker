#!/usr/bin/env node
// Builds results/<run>/charts.html from summary.json: a self-contained page
// (no external scripts) with quality vs cost, quality vs speed, rankings,
// criteria heatmap, length buckets, latency spread, cost and a full table.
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
  G1: 'Exact fix', G2: 'Error recall', G3: 'Error precision', G5: 'Meaning kept', G6: 'Language & orthography', G7: 'Minimal edit',
  T1: 'Adequacy', T2: 'Fluency', T3: 'chrF', T4: 'Preservation', T5: 'Language & script', T6: 'Register',
  N1: 'Tone match', N2: 'Meaning kept', N3: 'Facts kept', N4: 'Fluency', N5: 'Language lock', N6: 'Length fit',
  H1: 'Naturalness', H2: 'AI patterns removed', H3: 'Meaning & facts', H4: 'Facts kept', H5: 'Voice match', H6: 'Language lock', H7: 'Length',
};

const models = Object.entries(summary.models).map(([id, e]) => {
  const meta = manifest.models.find((m) => m.id === id) ?? {};
  const fpr = Object.values(e.datasets).map((d) => d.false_positive_rate).filter((v) => v !== undefined);
  return {
    id,
    short: id.split('/').pop(),
    maker: meta.maker ?? '',
    production: /PRODUCTION/i.test(meta.note ?? ''),
    quality: e.overall.quality,
    judged: e.overall.judged_cases,
    pending: e.overall.pending_cases,
    failed: e.overall.failed,
    total: e.overall.total_cases,
    median_s: e.speed.median_ms / 1000,
    p90_s: e.speed.p90_ms / 1000,
    retried: e.speed.first_try_rate == null ? null : 1 - e.speed.first_try_rate,
    cost_1k: e.cost.per_1k_requests_usd,
    tps: e.usage?.median_out_tokens_per_s ?? null,
    out_tokens: e.usage?.avg_out_tokens ?? null,
    reasoning_share: e.usage?.reasoning_share ?? null,
    buckets: Object.fromEntries(['short', 'medium', 'long'].map((b) => [b, e.by_bucket[b]?.quality ?? null])),
    datasets: Object.fromEntries(Object.entries(e.datasets).map(([k, d]) => [k, { quality: d.quality, criteria: Object.fromEntries(Object.entries(d.criteria).map(([c, v]) => [c, v.mean])) }])),
    fpr: fpr.length ? fpr.reduce((s, v) => s + v, 0) / fpr.length : null,
  };
});

const data = {
  run: RUN,
  generated: summary.generated_at,
  judge: summary.judge,
  prompts: manifest.prompt_hashes,
  datasets: manifest.datasets.map((d) => ({ key: d.key, count: d.count })),
  names: NAMES,
  models,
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
  --accent: #2a78d6; --accent-ring: #fcfcfb; --dim: #b9b8b1; --prod: #eb6834;
  --seq-0: #f0efec; --seq-1: #cde2fb; --seq-2: #9ec5f4; --seq-3: #6da7ec; --seq-4: #3987e5; --seq-5: #256abf; --seq-6: #184f95; --seq-7: #0d366b;
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) {
    color-scheme: dark;
    --page: #0d0d0d; --surface: #1a1a19; --ink: #f0efec; --ink-2: #c3c2b7; --muted: #898781;
    --grid: #2c2c2a; --axis: #383835; --border: rgba(255,255,255,0.10);
    --accent: #3987e5; --accent-ring: #1a1a19; --dim: #5a5955; --prod: #d95926;
    --seq-0: #2c2c2a; --seq-1: #104281; --seq-2: #184f95; --seq-3: #1c5cab; --seq-4: #256abf; --seq-5: #2a78d6; --seq-6: #5598e7; --seq-7: #9ec5f4;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --page: #0d0d0d; --surface: #1a1a19; --ink: #f0efec; --ink-2: #c3c2b7; --muted: #898781;
  --grid: #2c2c2a; --axis: #383835; --border: rgba(255,255,255,0.10);
  --accent: #3987e5; --accent-ring: #1a1a19; --dim: #5a5955; --prod: #d95926;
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
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.grid2 > .card { margin: 0; min-width: 0; }
@media (max-width: 820px) { .grid2 { grid-template-columns: 1fr; } }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0; }
@media (max-width: 820px) { .kpis { grid-template-columns: repeat(2, 1fr); } }
.kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
.kpi .label { color: var(--ink-2); font-size: 12.5px; }
.kpi .value { font-size: 26px; font-weight: 650; margin: 2px 0; }
.kpi .who { color: var(--ink-2); font-size: 12.5px; overflow-wrap: anywhere; }
svg { display: block; width: 100%; height: auto; overflow: visible; }
svg text { fill: var(--ink-2); font-size: 11px; font-family: inherit; }
svg .tick text { fill: var(--muted); font-variant-numeric: tabular-nums; }
svg .gridline { stroke: var(--grid); stroke-width: 1; }
svg .axisline { stroke: var(--axis); stroke-width: 1; }
svg .lbl { fill: var(--ink); font-size: 11px; }
svg .axis-title { fill: var(--ink-2); font-size: 11.5px; }
.legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12.5px; color: var(--ink-2); margin: 4px 0 8px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }
.tip { position: fixed; pointer-events: none; background: var(--surface); color: var(--ink); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 12.5px; box-shadow: 0 4px 16px rgba(0,0,0,.12); display: none; z-index: 10; max-width: 280px; }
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
.step { border: 1px solid var(--border); border-radius: 10px; padding: 12px; position: relative; }
.step .n { color: var(--accent); font-weight: 700; font-size: 12px; }
.step h3 { font-size: 14px; margin: 2px 0 4px; }
.step p { margin: 0; color: var(--ink-2); font-size: 12.5px; }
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

  <div class="kpis" id="kpis"></div>

  <div class="grid2">
    <section class="card">
      <h2>Quality vs cost</h2>
      <p class="note">Up and to the left is better. Blue = best value (no model is both cheaper and better). Cost axis is logarithmic.</p>
      <div class="legend"><span><i style="background:var(--accent)"></i>Best value</span><span><i style="background:var(--dim)"></i>Other models</span><span><i style="background:var(--prod)"></i>Production</span></div>
      <div id="c-cost"></div>
    </section>
    <section class="card">
      <h2>Quality vs speed</h2>
      <p class="note">Up and to the left is better. Speed = typical (median) time to the full answer.</p>
      <div class="legend"><span><i style="background:var(--accent)"></i>Best trade-off</span><span><i style="background:var(--dim)"></i>Other models</span><span><i style="background:var(--prod)"></i>Production</span></div>
      <div id="c-speed"></div>
    </section>
  </div>

  <section class="card">
    <h2>Quality ranking</h2>
    <p class="note">Weighted rubric total, 0–100 (RUBRICS.md), across every case in the run.</p>
    <div id="c-rank"></div>
  </section>

  <section class="card">
    <h2>Score by criterion</h2>
    <p class="note">Each cell is the model's average on one rubric criterion (0–100). Darker = better. Grey dashes are criteria not scored yet.</p>
    <div class="scroll" id="c-heat"></div>
  </section>

  <div class="grid2">
    <section class="card">
      <h2>Quality by text length</h2>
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
      <div class="step"><div class="n">1</div><h3>Test cases</h3><p>Fixed JSONL sets per task and language, 30% short / 40% medium / 30% long. Same cases for every model.</p></div>
      <div class="step"><div class="n">2</div><h3>Run</h3><p>run.mjs sends each case through the app's real prompts, 30–50 parallel workers, one pinned host per model. Saves answer, time, tokens, cost.</p></div>
      <div class="step"><div class="n">3</div><h3>Auto-score</h3><p>score.mjs measures what code can: exact fix, errors found, wrong edits, facts kept, AI phrases removed, length, script.</p></div>
      <div class="step"><div class="n">4</div><h3>Judge</h3><p>Claude reads the blind queue (models labelled A, B, C…, shuffled per case) and scores meaning, tone, naturalness, voice with reasons.</p></div>
      <div class="step"><div class="n">5</div><h3>Report</h3><p>report.mjs merges both into report.md and summary.json; charts.mjs draws this page.</p></div>
    </div>
  </section>
</main>
<div class="tip" id="tip"></div>
<script>
const DATA = ${JSON.stringify(data)};
const M = DATA.models.filter((m) => m.quality != null);
const f1 = (v) => (v == null ? '–' : v.toFixed(1));
const f2 = (v) => (v == null ? '–' : v.toFixed(2));
const money = (v) => (v == null ? '–' : '$' + (v < 0.1 ? v.toFixed(3) : v.toFixed(2)));
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
const tip = document.getElementById('tip');
function showTip(ev, html) { tip.innerHTML = html; tip.style.display = 'block'; const x = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8); const y = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8); tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
function hideTip() { tip.style.display = 'none'; }
const tipFor = (m) => '<b>' + m.id + '</b><span>Quality ' + f1(m.quality) + ' · ' + f2(m.median_s) + ' s median · ' + f2(m.p90_s) + ' s p90 · ' + money(m.cost_1k) + ' / 1k req</span>';
function hover(node, html) { node.addEventListener('mousemove', (e) => showTip(e, html)); node.addEventListener('mouseleave', hideTip); }

// ---------- meta + pending ----------
const pend = M.reduce((s, m) => s + m.pending, 0);
document.getElementById('meta').textContent = 'Run ' + DATA.run + ' · ' + M.length + ' models · ' + DATA.datasets.map((d) => d.key + ' (' + d.count + ')').join(', ') + ' · judge: ' + DATA.judge + ' · generated ' + DATA.generated.slice(0, 16).replace('T', ' ');
if (pend) document.getElementById('pending').innerHTML = '<p class="pending">Judging pending for ' + pend.toLocaleString() + ' answers: quality uses the automatic criteria only and will change after judging.</p>';

// ---------- KPIs ----------
const best = [...M].sort((a, b) => b.quality - a.quality)[0];
const cheap = [...M].sort((a, b) => a.cost_1k - b.cost_1k)[0];
const fast = [...M].sort((a, b) => a.median_s - b.median_s)[0];
const prod = M.find((m) => m.production);
const k = [
  ['Best quality', f1(best.quality), best.short],
  ['Cheapest', money(cheap.cost_1k), cheap.short + ' · per 1,000 requests'],
  ['Fastest', f2(fast.median_s) + ' s', fast.short + ' · median'],
  prod ? ['Production model', f1(prod.quality), prod.short + ' · rank ' + ([...M].sort((a, b) => b.quality - a.quality).indexOf(prod) + 1) + ' of ' + M.length] : null,
].filter(Boolean);
document.getElementById('kpis').innerHTML = k.map(([l, v, w]) => '<div class="kpi"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="who">' + w + '</div></div>').join('');

// ---------- Pareto frontier (lower x, higher quality) ----------
function frontier(key) {
  const s = [...M].sort((a, b) => a[key] - b[key] || b.quality - a.quality);
  const out = new Set(); let bestQ = -Infinity;
  for (const m of s) if (m.quality > bestQ) { out.add(m.id); bestQ = m.quality; }
  return out;
}

// ---------- scatter ----------
function scatter(target, key, { log = false, fmt, title }) {
  const host = document.getElementById(target); host.innerHTML = '';
  const W = Math.max(300, host.clientWidth), H = Math.round(Math.min(380, Math.max(280, W * 0.68))), L = 44, R = 16, T = 12, B = 40;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Quality vs ' + title });
  const xs = M.map((m) => m[key]).filter((v) => v > 0);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  const tx = log ? (v) => Math.log10(v) : (v) => v;
  if (log) { x0 = Math.pow(10, Math.floor(Math.log10(x0) * 2) / 2); x1 = Math.pow(10, Math.ceil(Math.log10(x1) * 2) / 2); } else { x0 = 0; x1 = Math.ceil(x1 * 1.1 * 2) / 2; }
  const qs = M.map((m) => m.quality);
  const y0 = Math.max(0, Math.floor((Math.min(...qs) - 5) / 10) * 10), y1 = Math.min(100, Math.ceil((Math.max(...qs) + 3) / 10) * 10);
  const X = (v) => L + ((tx(v) - tx(x0)) / (tx(x1) - tx(x0))) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const gy = el('g', { class: 'tick' }, svg);
  for (let v = y0; v <= y1; v += 10) { el('line', { class: 'gridline', x1: L, x2: W - R, y1: Y(v), y2: Y(v) }, gy); el('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }, gy).textContent = v; }
  const ticks = log ? (W < 420 ? [0.001, 0.01, 0.1, 1, 10] : [0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 3, 10]).filter((v) => v >= x0 && v <= x1) : ((n) => Array.from({ length: n }, (_, i) => +(x0 + ((x1 - x0) * i) / (n - 1)).toFixed(1)))(W < 420 ? 4 : 6);
  for (const v of ticks) el('text', { x: X(v), y: H - B + 16, 'text-anchor': 'middle' }, gy).textContent = fmt(v);
  el('line', { class: 'axisline', x1: L, x2: W - R, y1: H - B, y2: H - B }, svg);
  el('text', { class: 'axis-title', x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, svg).textContent = title;
  el('text', { class: 'axis-title', x: 12, y: T + 4, transform: 'rotate(-90 12 ' + (T + 4) + ')', 'text-anchor': 'end' }, svg).textContent = 'Quality';
  const fr = frontier(key);
  const fpts = M.filter((m) => fr.has(m.id)).sort((a, b) => a[key] - b[key]);
  if (fpts.length > 1) el('polyline', { points: fpts.map((m) => X(m[key]) + ',' + Y(m.quality)).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', opacity: 0.45 }, svg);
  const order = [...M].sort((a, b) => (fr.has(a.id) ? 1 : 0) - (fr.has(b.id) ? 1 : 0));
  const placed = [];
  for (const m of order) {
    const cx = X(m[key]), cy = Y(m.quality);
    const color = m.production ? 'var(--prod)' : fr.has(m.id) ? 'var(--accent)' : 'var(--dim)';
    el('circle', { cx, cy, r: 6, fill: color, stroke: 'var(--accent-ring)', 'stroke-width': 2 }, svg);
    const hit = el('circle', { cx, cy, r: 13, fill: 'transparent' }, svg);
    hover(hit, tipFor(m));
  }
  // Labels for the highlighted points, placed after every dot exists so they avoid dots and each other.
  // Each label tries right, left, above and below its dot, then steps further out.
  const dots = M.map((m) => ({ x: X(m[key]), y: Y(m.quality) }));
  const hitsBox = (b) => placed.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0) || dots.some((d) => d.x > b.x0 - 5 && d.x < b.x1 + 5 && d.y > b.y0 - 5 && d.y < b.y1 + 5);
  const inside = (b) => b.x0 >= L && b.x1 <= W - 2 && b.y0 >= 0 && b.y1 <= H - B;
  for (const m of order.filter((m) => fr.has(m.id) || m.production).reverse()) {
    const cx = X(m[key]), cy = Y(m.quality), tw = m.short.length * 6.2 + 4, th = 12;
    let best = null;
    for (let step = 0; step < 6 && !best; step++) {
      const d = 8 + step * 12;
      for (const [x0, y0] of [[cx + d, cy - th / 2], [cx - d - tw, cy - th / 2], [cx - tw / 2, cy - d - th], [cx - tw / 2, cy + d], [cx + d, cy - d - th], [cx - d - tw, cy + d]]) {
        const b = { x0, y0, x1: x0 + tw, y1: y0 + th };
        if (inside(b) && !hitsBox(b)) { best = b; break; }
      }
    }
    if (!best) continue; // no free spot: the tooltip still names it
    placed.push(best);
    const lx = (best.x0 + best.x1) / 2, ly = best.y1 - 2;
    if (Math.hypot(lx - cx, (best.y0 + best.y1) / 2 - cy) > 22) el('line', { x1: cx, y1: cy, x2: Math.max(best.x0, Math.min(cx, best.x1)), y2: cy < best.y0 ? best.y0 : best.y1, stroke: 'var(--axis)', 'stroke-width': 1 }, svg);
    el('text', { class: 'lbl', x: lx, y: ly, 'text-anchor': 'middle' }, svg).textContent = m.short;
  }
  host.appendChild(svg);
}

// ---------- horizontal bars ----------
function hbars(target, rows, { value, fmt, max, color }) {
  const host = document.getElementById(target); host.innerHTML = '';
  const W = Math.max(300, host.clientWidth), rowH = 24, L = W < 520 ? 140 : 200, R = 56, H = rows.length * rowH + 8;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img' });
  const S = (v) => ((W - L - R) * v) / max;
  rows.forEach((m, i) => {
    const y = 4 + i * rowH;
    el('text', { class: 'lbl', x: L - 8, y: y + 15, 'text-anchor': 'end' }, svg).textContent = m.short + (m.production ? ' (production)' : '');
    const v = value(m); const w = Math.max(2, S(v));
    el('path', { d: 'M' + L + ',' + (y + 4) + 'h' + (w - 4) + 'a4,4 0 0 1 4,4v8a4,4 0 0 1 -4,4h-' + (w - 4) + 'z', fill: color(m) }, svg);
    el('text', { x: L + w + 6, y: y + 15 }, svg).textContent = fmt(v);
    const hit = el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, svg);
    hover(hit, tipFor(m));
  });
  host.appendChild(svg);
}

// ---------- heatmap ----------
function heat(target, cols, cell, colLabel, group) {
  const host = document.getElementById(target); host.innerHTML = '';
  const ranked = [...M].sort((a, b) => b.quality - a.quality);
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
  cols.forEach((c, j) => {
    colLabel(c).forEach((t, li, a) => { el('text', { x: L + j * cw + cw / 2, y: T - 8 - (a.length - 1 - li) * 12, 'text-anchor': 'middle' }, svg).textContent = t; });
  });
  ranked.forEach((m, i) => {
    const y = T + i * rh;
    el('text', { class: 'lbl', x: L - 8, y: y + 16, 'text-anchor': 'end' }, svg).textContent = m.short;
    cols.forEach((c, j) => {
      const v = cell(m, c); const x = L + j * cw;
      const step = v == null ? null : Math.max(0, Math.min(7, Math.floor(v / 12.5)));
      el('rect', { x: x + 1, y: y + 1, width: cw - 2, height: rh - 2, rx: 3, fill: step == null ? 'var(--seq-0)' : 'var(--seq-' + step + ')' }, svg);
      const t = el('text', { x: x + cw / 2, y: y + 16, 'text-anchor': 'middle', style: 'fill:' + (step != null && step >= 4 ? '#fff' : 'var(--ink)') + ';font-variant-numeric:tabular-nums' }, svg);
      t.textContent = v == null ? '–' : v.toFixed(0);
      const hit = el('rect', { x, y, width: cw, height: rh, fill: 'transparent' }, svg);
      hover(hit, '<b>' + m.id + '</b><span>' + colLabel(c).join(' ') + ': ' + (v == null ? 'not scored yet' : v.toFixed(1)) + '</span>');
    });
  });
  host.appendChild(svg);
}
const wrap2 = (t) => { if (t.length <= 12) return [t]; const i = t.lastIndexOf(' ', Math.ceil(t.length / 2) + 3); return i > 0 ? [t.slice(0, i), t.slice(i + 1)] : [t]; };
const critCols = [];
for (const ds of DATA.datasets) {
  const keys = new Set(); M.forEach((m) => Object.keys(m.datasets[ds.key]?.criteria ?? {}).forEach((c) => keys.add(c)));
  const all = ['G1', 'G2', 'G3', 'G5', 'G6', 'G7', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7'];
  const task = ds.key.split('-')[0];
  for (const c of all) if (c[0] === { grammar: 'G', translation: 'T', tone: 'N', humanize: 'H' }[task]) critCols.push({ ds: ds.key, c, scored: keys.has(c) });
}
function drawAll() {
  scatter('c-cost', 'cost_1k', { log: true, fmt: (v) => '$' + v, title: 'Cost per 1,000 requests (USD, log scale)' });
  scatter('c-speed', 'median_s', { fmt: (v) => v + ' s', title: 'Median answer time (seconds)' });
  hbars('c-rank', [...M].sort((a, b) => b.quality - a.quality), { value: (m) => m.quality, fmt: f1, max: 100, color: (m) => (m.production ? 'var(--prod)' : 'var(--accent)') });
  hbars('c-costbar', [...M].sort((a, b) => a.cost_1k - b.cost_1k), { value: (m) => m.cost_1k, fmt: money, max: Math.max(...M.map((m) => m.cost_1k)) * 1.05, color: (m) => (m.production ? 'var(--prod)' : 'var(--accent)') });
  heat('c-heat', critCols, (m, col) => m.datasets[col.ds]?.criteria[col.c] ?? null, (col) => [...wrap2(DATA.names[col.c] ?? col.c), col.c], (col) => col.ds);
  heat('c-len', ['short', 'medium', 'long'], (m, b) => m.buckets[b], (b) => [b[0].toUpperCase() + b.slice(1)]);
  latency();
}

// ---------- latency dumbbell ----------
function latency() {
  const rows = [...M].sort((a, b) => a.median_s - b.median_s);
  const host = document.getElementById('c-lat'); host.innerHTML = '';
  const W = Math.max(300, host.clientWidth), rowH = 22, L = W < 520 ? 130 : 170, R = 70, H = rows.length * rowH + 30;
  const max = Math.ceil(Math.max(...rows.map((m) => m.p90_s)) + 0.5);
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Latency median and p90' });
  const X = (v) => L + ((W - L - R) * v) / max;
  const g = el('g', { class: 'tick' }, svg);
  for (let v = 0; v <= max; v += max > 8 ? 2 : 1) { el('line', { class: 'gridline', x1: X(v), x2: X(v), y1: 0, y2: H - 24 }, g); el('text', { x: X(v), y: H - 8, 'text-anchor': 'middle' }, g).textContent = v + ' s'; }
  rows.forEach((m, i) => {
    const y = 10 + i * rowH;
    el('text', { class: 'lbl', x: L - 8, y: y + 4, 'text-anchor': 'end' }, svg).textContent = m.short;
    const c = m.production ? 'var(--prod)' : 'var(--accent)';
    el('line', { x1: X(m.median_s), x2: X(m.p90_s), y1: y, y2: y, stroke: c, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.55 }, svg);
    el('circle', { cx: X(m.median_s), cy: y, r: 5, fill: c, stroke: 'var(--accent-ring)', 'stroke-width': 2 }, svg);
    el('text', { x: X(m.p90_s) + 6, y: y + 4 }, svg).textContent = f1(m.median_s) + ' / ' + f1(m.p90_s);
    hover(el('rect', { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: 'transparent' }, svg), tipFor(m));
  });
  host.appendChild(svg);
}

// ---------- table ----------
(() => {
  const cols = [
    ['Model', (m) => m.id, (m) => m.id],
    ['Quality', (m) => m.quality, (m) => f1(m.quality)],
    ['Short', (m) => m.buckets.short, (m) => f1(m.buckets.short)],
    ['Medium', (m) => m.buckets.medium, (m) => f1(m.buckets.medium)],
    ['Long', (m) => m.buckets.long, (m) => f1(m.buckets.long)],
    ['Median s', (m) => m.median_s, (m) => f2(m.median_s)],
    ['p90 s', (m) => m.p90_s, (m) => f2(m.p90_s)],
    ['Out tok/s', (m) => m.tps, (m) => f1(m.tps)],
    ['$ / 1k req', (m) => m.cost_1k, (m) => money(m.cost_1k)],
    ['Avg out tokens', (m) => m.out_tokens, (m) => f1(m.out_tokens)],
    ['Reasoning %', (m) => m.reasoning_share, (m) => (m.reasoning_share == null ? '–' : (100 * m.reasoning_share).toFixed(0) + '%')],
    ['Clean text changed', (m) => m.fpr, (m) => (m.fpr == null ? '–' : (100 * m.fpr).toFixed(0) + '%')],
    ['Failed', (m) => m.failed, (m) => m.failed + ' / ' + m.total],
    ['Retried', (m) => m.retried, (m) => (m.retried == null ? '–' : (100 * m.retried).toFixed(0) + '%')],
  ];
  let sortK = 1, dirDesc = true;
  const host = document.getElementById('c-table');
  function draw() {
    const rows = [...DATA.models].sort((a, b) => { const va = cols[sortK][1](a), vb = cols[sortK][1](b); if (va == null) return 1; if (vb == null) return -1; return (va > vb ? 1 : va < vb ? -1 : 0) * (dirDesc ? -1 : 1); });
    host.innerHTML = '<table><thead><tr>' + cols.map((c, i) => '<th data-i="' + i + '">' + c[0] + (i === sortK ? (dirDesc ? ' ↓' : ' ↑') : '') + '</th>').join('') + '</tr></thead><tbody>' + rows.map((m) => '<tr' + (m.production ? ' class="prod"' : '') + '>' + cols.map((c) => '<td>' + c[2](m) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    host.querySelectorAll('th').forEach((th) => th.addEventListener('click', () => { const i = +th.dataset.i; if (i === sortK) dirDesc = !dirDesc; else { sortK = i; dirDesc = i !== 0 && !['Median s', 'p90 s', '$ / 1k req', 'Failed', 'Retried', 'Clean text changed', 'Reasoning %', 'Avg out tokens'].includes(cols[i][0]); } draw(); }));
  }
  draw();
})();

drawAll();
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(drawAll, 150); });

// ---------- theme toggle ----------
document.getElementById('theme').addEventListener('click', () => {
  const r = document.documentElement; const dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = dark ? 'light' : 'dark';
});
</script>
</body>
</html>
`;
writeFileSync(join(dir, 'charts.html'), html);
console.log(`wrote ${join(dir, 'charts.html')} (${M_count()} models)`);
function M_count() {
  return models.filter((m) => m.quality != null).length;
}
