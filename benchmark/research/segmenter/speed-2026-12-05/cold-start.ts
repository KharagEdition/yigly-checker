/**
 * Cold start: wall time from starting a new process to its first segmentation result on stdout.
 * 10 runs each, median and min. Also the bare runtime start (node -e 0, python -I -c pass) for reference.
 *
 * The TypeScript segmenter is first compiled with tsc into <work>/ts-build (the backend runs compiled JS,
 * not ts-node). The wasm child is plain JS doing what wasm-seg.ts does.
 *
 * Run from `backend/` after the Rust builds:
 *   node -r ts-node/register/transpile-only ../benchmark/research/segmenter/speed-2026-12-05/cold-start.ts --work <dir> --out results/cold-start.json
 */
import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const argv = process.argv.slice(2);
const opt = (n: string): string => argv[argv.indexOf('--' + n) + 1];
const work = path.resolve(opt('work'));
const here = __dirname;
const exe = path.join(here, 'rust/target/release/seg' + (process.platform === 'win32' ? '.exe' : ''));
const wasmFile = path.join(here, 'rust/target/wasm32-unknown-unknown/release/yigly_segmenter_proto.wasm');
const SAMPLE = 'བཀྲ་ཤིས་བདེ་ལེགས། བོད་ཀྱི་སྐད་ཡིག';

// compile the TypeScript segmenter as the backend build would
const tsOut = path.join(work, 'ts-build');
const backend = path.resolve(here, '../../../../backend');
execFileSync(process.execPath, [path.join(backend, 'node_modules/typescript/bin/tsc'), '--outDir', tsOut, '--module', 'commonjs', '--target', 'es2022', '--skipLibCheck',
  path.join(backend, 'src/utils/tibetan/segmenter/index.ts')]);
const tsIndex = path.join(tsOut, 'index.js');

const tsChild = `const t=performance.now();const s=require(${JSON.stringify(tsIndex)});const n=s.segment(${JSON.stringify(SAMPLE)}).length;` +
  `console.log(JSON.stringify({tokens:n,firstResultMs:+(performance.now()-t).toFixed(2)}))`;
const wasmChild = `const t=performance.now();const fs=require('fs');const ex=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(${JSON.stringify(wasmFile)})),{}).exports;` +
  `ex.seg_init();const s=${JSON.stringify(SAMPLE)};const p=ex.seg_input(s.length);const a=new Uint16Array(ex.memory.buffer,p,s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);` +
  `const n=ex.seg_run(s.length,0);console.log(JSON.stringify({tokens:n,firstResultMs:+(performance.now()-t).toFixed(2)}))`;
const botokChild = `import time;t=time.perf_counter()\nfrom botok import WordTokenizer\nwt=WordTokenizer()\nn=len(wt.tokenize(${JSON.stringify(SAMPLE)},split_affixes=True))\n` +
  `import json;print(json.dumps({"tokens":n,"firstResultMs":round((time.perf_counter()-t)*1000,1)}),flush=True)`;

const systems: [string, string, string[]][] = [
  ['node-bare', process.execPath, ['-e', '0']],
  ['ts-node (compiled JS)', process.execPath, ['-e', tsChild]],
  ['rust-wasm-node', process.execPath, ['-e', wasmChild]],
  ['rust-native', exe, ['cold']],
  ['python-bare', 'python', ['-I', '-c', 'pass']],
  ['botok-python', 'python', ['-I', '-c', botokChild]],
];

/** ms from spawn to the first stdout byte (or to exit when the child prints nothing). */
function once(cmd: string, args: string[]): Promise<{ ms: number; out: string }> {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    let first = -1;
    let out = '';
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (d: Buffer) => {
      if (first < 0) first = performance.now() - t0;
      out += d.toString();
    });
    p.on('error', reject);
    p.on('close', () => resolve({ ms: first < 0 ? performance.now() - t0 : first, out: out.trim() }));
  });
}

async function main(): Promise<void> {
  const result: Record<string, unknown>[] = [];
  for (const [name, cmd, args] of systems) {
    await once(cmd, args); // warm the OS file cache
    const ms: number[] = [];
    let inner: unknown;
    for (let r = 0; r < 10; r++) {
      const o = await once(cmd, args);
      ms.push(o.ms);
      if (o.out) inner = JSON.parse(o.out.split('\n').pop() as string);
    }
    ms.sort((a, b) => a - b);
    const row = { system: name, runs: ms.length, medianMs: +((ms[4] + ms[5]) / 2).toFixed(1), minMs: +ms[0].toFixed(1), insideProcess: inner };
    console.log(JSON.stringify(row));
    result.push(row);
  }
  fs.writeFileSync(opt('out'), JSON.stringify(result, null, 1) + '\n');
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
