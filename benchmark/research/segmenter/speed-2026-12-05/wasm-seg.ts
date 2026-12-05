/**
 * The Rust prototype compiled to WebAssembly (plain wasm32-unknown-unknown exports, no wasm-bindgen),
 * wrapped so that it returns the same Token objects as the TypeScript segmenter. This is how the backend
 * would call it: copy the UTF-16 text into wasm memory, run, read 6 numbers per token, build the objects.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Token, TokenKind } from '../../../../backend/src/utils/tibetan/segmenter';

const KINDS: TokenKind[] = ['word', 'particle', 'unknown', 'punctuation', 'number', 'space', 'other'];
const NONE = 0xffffffff;

interface Exports {
  memory: WebAssembly.Memory;
  seg_init(): number;
  seg_input(len: number): number;
  seg_run(len: number, split: number): number;
  seg_output(): number;
}

export const WASM_FILE = path.join(__dirname, 'rust/target/wasm32-unknown-unknown/release/yigly_segmenter_proto.wasm');

export interface WasmSegmenter {
  /** Same result as the TypeScript `segment()`. */
  segment(text: string, options?: { splitAffixes?: boolean }): Token[];
  /** Spans only (no token objects): what a caller gets if it reads the numbers directly. */
  segmentRaw(text: string): number;
  words: number;
}

export function loadWasmSegmenter(file = WASM_FILE): WasmSegmenter {
  const mod = new WebAssembly.Module(fs.readFileSync(file));
  const ex = new WebAssembly.Instance(mod, {}).exports as unknown as Exports;
  const words = ex.seg_init();
  const run = (text: string, split: boolean): number => {
    const n = text.length;
    const p = ex.seg_input(n);
    const inp = new Uint16Array(ex.memory.buffer, p, n);
    for (let i = 0; i < n; i++) inp[i] = text.charCodeAt(i);
    return ex.seg_run(n, split ? 1 : 0);
  };
  return {
    words,
    segmentRaw: (text) => run(text, false),
    segment(text, options) {
      const nt = run(text, options?.splitAffixes === true);
      const o = new Uint32Array(ex.memory.buffer, ex.seg_output(), nt * 6);
      const out: Token[] = new Array(nt);
      for (let t = 0, x = 0; t < nt; t++, x += 6) {
        const start = o[x];
        const end = o[x + 1];
        const tok: Token = { text: text.slice(start, end), start, end, kind: KINDS[o[x + 2]], known: o[x + 3] === 1 };
        if (o[x + 4] !== NONE) tok.affix = { text: text.slice(o[x + 4], o[x + 5]), start: o[x + 4], end: o[x + 5] };
        out[t] = tok;
      }
      return out;
    },
  };
}
