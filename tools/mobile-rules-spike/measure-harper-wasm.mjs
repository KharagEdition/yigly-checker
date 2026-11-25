// harper.js 3.2.0 (Harper compiled to WebAssembly, what the extension and web app run) in node, on the
// same 354 English benchmark inputs as harper-probe: init time, lint time, and memory.
//   node measure-harper-wasm.mjs
import { readFileSync } from "node:fs";
import { LocalLinter, Dialect } from "harper.js";
import { binaryInlined as binary } from "harper.js/binaryInlined";

const texts = readFileSync("../../benchmark/data/grammar/en.jsonl", "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l).input);
const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;
const mb = (n) => Math.round(n / 1048576);

const rss0 = process.memoryUsage().rss;
const t0 = process.hrtime.bigint();
const linter = new LocalLinter({ binary, dialect: Dialect.British });
await linter.setup();
await linter.lint("Warm up.");
const initMs = ms(t0);
const rssInit = process.memoryUsage().rss;

const times = [];
let lints = 0;
for (const t of texts) {
  const s = process.hrtime.bigint();
  lints += (await linter.lint(t)).length;
  times.push(ms(s));
}
times.sort((a, b) => a - b);
const q = (p) => +times[Math.min(times.length - 1, Math.floor(p * times.length))].toFixed(3);
console.log(JSON.stringify({
  texts: texts.length,
  lints,
  initMs: +initMs.toFixed(1),
  lintMeanMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3),
  lintP50Ms: q(0.5),
  lintP95Ms: q(0.95),
  lintMaxMs: q(1),
  nodeRssStartMB: mb(rss0),
  nodeRssAfterInitMB: mb(rssInit),
  nodeRssEndMB: mb(process.memoryUsage().rss),
  arrayBuffersMB: mb(process.memoryUsage().arrayBuffers),
}));
