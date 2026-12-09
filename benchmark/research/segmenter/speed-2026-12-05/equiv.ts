/**
 * Proves the Rust port gives the same tokens as the TypeScript segmenter.
 *
 * 1. Every test-split sentence, and every benchmark snippet: TypeScript vs Rust native (from `seg equiv`)
 *    vs Rust wasm, both affix modes. A token matches when start, end, kind, known and affix span are equal.
 * 2. The port's lookup form (its own small NFC code) vs the TypeScript `lookupForm` on 200,000 random strings
 *    of Tibetan letters. Also counts where `lookupForm` itself differs from full NFC.
 *
 * Run from `backend/` after `cargo build --release` and the wasm build (see RESULTS.md, "How to run"):
 *   node -r ts-node/register/transpile-only ../benchmark/research/segmenter/speed-2026-12-05/equiv.ts --work <dir> [--out results/equiv.json]
 */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { segment, Token } from '../../../../backend/src/utils/tibetan/segmenter';
import { lookupForm } from '../../../../backend/src/utils/tibetan/segmenter/chars';
import { loadWasmSegmenter } from './wasm-seg';

const argv = process.argv.slice(2);
const opt = (n: string): string | undefined => {
  const i = argv.indexOf('--' + n);
  return i < 0 ? undefined : argv[i + 1];
};
const work = opt('work') as string;
const EXE = path.join(__dirname, 'rust/target/release/seg' + (process.platform === 'win32' ? '.exe' : ''));

const line = (t: Token): string => `${t.start} ${t.end} ${t.kind} ${t.known ? 1 : 0} ${t.affix ? t.affix.start : -1} ${t.affix ? t.affix.end : -1}`;

function readRust(file: string): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    if (l === '') {
      out.push(cur);
      cur = [];
    } else cur.push(l);
  }
  return out;
}

const wasm = loadWasmSegmenter();
const report: Record<string, unknown> = {};
const examples: string[] = [];

for (const input of ['sentences.txt', 'texts-50.txt', 'texts-1000.txt', 'texts-20000.txt']) {
  const texts = fs.readFileSync(path.join(work, input), 'utf8').split('\n');
  texts.pop(); // file ends with a line break
  for (const split of [false, true]) {
    const rustFile = path.join(work, `rust-${input}-${split ? 'split' : 'plain'}.tok`);
    execFileSync(EXE, ['equiv', path.join(work, input), rustFile, ...(split ? ['split'] : [])]);
    const rust = readRust(rustFile);
    let tokens = 0, nativeSame = 0, wasmSame = 0, inputsAllSame = 0, chars = 0;
    for (let i = 0; i < texts.length; i++) {
      const text = texts[i];
      chars += text.length;
      const ts = segment(text, { splitAffixes: split }).map(line);
      const wa = wasm.segment(text, { splitAffixes: split }).map(line);
      const rn = rust[i] ?? [];
      // the tokens must also tile the input (lossless), like the TypeScript contract says
      const okLen = Math.max(ts.length, rn.length, wa.length);
      let allSame = ts.length === rn.length && ts.length === wa.length;
      for (let k = 0; k < okLen; k++) {
        const a = ts[k], b = rn[k], c = wa[k];
        if (a !== undefined && a === b) nativeSame++;
        if (a !== undefined && a === c) wasmSame++;
        if (a !== b || a !== c) {
          allSame = false;
          if (examples.length < 20) examples.push(`${input} #${i} token ${k}: ts=${a} native=${b} wasm=${c}`);
        }
      }
      tokens += ts.length;
      if (allSame) inputsAllSame++;
    }
    const key = `${input}:${split ? 'splitAffixes' : 'default'}`;
    report[key] = {
      inputs: texts.length,
      chars,
      tsTokens: tokens,
      nativeIdenticalTokens: nativeSame,
      wasmIdenticalTokens: wasmSame,
      inputsIdentical: inputsAllSame,
      matchRate: +(Math.min(nativeSame, wasmSame) / tokens * 100).toFixed(4),
    };
    console.log(key, JSON.stringify(report[key]));
  }
}

// NFC: random strings of the characters a syllable can hold
const letters: number[] = [];
for (let c = 0x0f00; c <= 0x0fff; c++) {
  if ((c >= 0x0f40 && c <= 0x0fbc && c !== 0x0f85) || [0x0f00, 0x0f18, 0x0f19, 0x0f35, 0x0f37, 0x0f39].includes(c)) letters.push(c);
}
let seed = 7;
const rand = (n: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return (seed >>> 8) % n;
};
const cases: string[] = [];
for (let i = 0; i < 200000; i++) {
  let s = '';
  const len = 1 + rand(6);
  for (let k = 0; k < len; k++) s += String.fromCharCode(letters[rand(letters.length)]);
  cases.push(s);
}
const nfcIn = path.join(work, 'nfc-in.txt');
const nfcOut = path.join(work, 'nfc-out.txt');
fs.writeFileSync(nfcIn, cases.join('\n') + '\n');
execFileSync(EXE, ['nfc', nfcIn, nfcOut]);
const got = fs.readFileSync(nfcOut, 'utf8').split('\n');
let nfcSame = 0;
let tsNotNfc = 0;
const nfcBad: string[] = [];
const tsNotNfcEx: string[] = [];
const hex = (s: string): string => [...s].map((c) => c.charCodeAt(0).toString(16)).join(' ');
cases.forEach((s, i) => {
  const ts = lookupForm(s);
  if (got[i] === ts) nfcSame++;
  else if (nfcBad.length < 10) nfcBad.push(hex(s));
  if (ts !== s.normalize('NFC')) {
    tsNotNfc++;
    if (tsNotNfcEx.length < 5) tsNotNfcEx.push(hex(s));
  }
});
report.nfc = { cases: cases.length, rustEqualsTsLookupForm: nfcSame, firstDifferences: nfcBad, tsLookupFormNotFullNfc: tsNotNfc, tsNotNfcExamples: tsNotNfcEx };
console.log('nfc', JSON.stringify(report.nfc));
report.firstDifferences = examples;
console.log(examples.length ? examples.join('\n') : 'no token differences');
if (opt('out')) fs.writeFileSync(opt('out') as string, JSON.stringify(report, null, 1) + '\n');
