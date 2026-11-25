// Runs dist/yigly-rules.js in QuickJS (WebAssembly build, quickjs-emscripten) and in a bare node:vm
// context (no globals), checks both against the contracts, and measures time and memory.
//   node build.mjs && node measure.mjs            (add --jitless to node for an interpreter-only V8)
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { getQuickJS } from "quickjs-emscripten";

const ROOT = "../..";
const src = readFileSync("dist/yigly-rules.js", "utf8");
const split = JSON.parse(readFileSync(`${ROOT}/shared/rule-fixtures/script-split.json`, "utf8")).cases;
const bo = readFileSync(`${ROOT}/benchmark/data/grammar/bo.jsonl`, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
// A long text: 20 cases joined, about a paragraph and a half, the most a keyboard would send at once.
const long = bo.slice(0, 20).map((c) => c.input).join(" ");

const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(3), p50: +q(0.5).toFixed(3), p95: +q(0.95).toFixed(3), max: +s[s.length - 1].toFixed(3) };
};

function checkSplit(fn) {
  let fail = 0;
  for (const c of split) {
    const got = JSON.parse(fn(c.text)).map((r) => [r.script, r.text]);
    if (JSON.stringify(got) !== JSON.stringify(c.runs)) { fail++; console.error("split mismatch", c.id); }
  }
  return { cases: split.length, fail };
}

function runAll(name, splitFn, checkFn) {
  const contract = checkSplit(splitFn);
  checkFn(bo[0].input); // warm
  const times = [], outs = [];
  let corrections = 0, issues = 0;
  for (const c of bo) {
    const t0 = process.hrtime.bigint();
    const out = checkFn(c.input);
    times.push(ms(t0));
    outs.push(out);
    const o = JSON.parse(out);
    corrections += o.corrections.length;
    issues += o.possibleIssues.length;
  }
  const longTimes = [];
  for (let i = 0; i < 10; i++) { const t0 = process.hrtime.bigint(); checkFn(long); longTimes.push(ms(t0)); }
  const avgChars = Math.round(bo.reduce((a, c) => a + c.input.length, 0) / bo.length);
  return { name, splitContract: contract, tibetanCases: bo.length, avgChars, corrections, possibleIssues: issues, perCheckMs: stats(times), longChars: long.length, longMs: stats(longTimes), outs };
}

// --- bare node:vm context (V8; with --jitless, interpreter only)
const t0 = process.hrtime.bigint();
const ctx = vm.createContext({});
vm.runInContext(src, ctx);
const v8Load = ms(t0);
const v8 = runAll(process.execArgv.includes("--jitless") ? "V8 --jitless (node:vm)" : "V8 JIT (node:vm)", (t) => ctx.YiglyRules.split(t), (t) => ctx.YiglyRules.tibetanCheck(t));
v8.loadMs = +v8Load.toFixed(2);

if (typeof WebAssembly === "undefined") {
  // node --jitless has no WebAssembly (like JavaScriptCore in an iOS app): V8 interpreter only.
  delete v8.outs;
  console.log(JSON.stringify({ bundleBytes: src.length, v8 }, null, 2));
  process.exit(0);
}

// --- QuickJS (Bellard QuickJS compiled to WebAssembly; native QuickJS on a phone is usually faster)
const QuickJS = await getQuickJS();
const rt = QuickJS.newRuntime();
rt.setMemoryLimit(64 * 1024 * 1024);
const mem = (label) => {
  const h = rt.computeMemoryUsage();
  const m = qctx.dump(h);
  h.dispose();
  return { at: label, usedKB: Math.round(m.memory_used_size / 1024), codeKB: Math.round(m.js_func_code_size / 1024), objects: m.obj_count };
};
const qctx = rt.newContext();
const memory = [mem("empty context")];
const tq = process.hrtime.bigint();
qctx.unwrapResult(qctx.evalCode(src, "yigly-rules.js")).dispose();
const qLoad = ms(tq);
memory.push(mem("bundle loaded"));
const api = qctx.getProp(qctx.global, "YiglyRules");
const fnSplit = qctx.getProp(api, "split");
const fnCheck = qctx.getProp(api, "tibetanCheck");
const call = (fn) => (text) => {
  const arg = qctx.newString(text);
  const r = qctx.unwrapResult(qctx.callFunction(fn, api, arg));
  arg.dispose();
  const s = qctx.getString(r);
  r.dispose();
  return s;
};
const qjs = runAll("QuickJS (wasm, quickjs-emscripten)", call(fnSplit), call(fnCheck));
qjs.loadMs = +qLoad.toFixed(2);
memory.push(mem("after 734 checks + 10 long"));
qjs.memory = memory;

// Same answers in both engines.
let differ = 0;
v8.outs.forEach((o, i) => { if (o !== qjs.outs[i]) differ++; });
delete v8.outs; delete qjs.outs;
console.log(JSON.stringify({ bundleBytes: src.length, sameAnswers: differ === 0, differ, v8, qjs }, null, 2));
[fnSplit, fnCheck, api].forEach((h) => h.dispose());
qctx.dispose();
rt.dispose();
