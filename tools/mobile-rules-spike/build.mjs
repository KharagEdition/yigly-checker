// Bundles entry.ts (splitter + Tibetan rule engine) into one ES2020 IIFE, dist/yigly-rules.js,
// with no imports and no host globals beyond globalThis. Prints raw and gzip sizes.
//   node build.mjs
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { gzipSync, brotliCompressSync } from "node:zlib";

const out = "dist/yigly-rules.js";
await build({
  entryPoints: ["entry.ts"],
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  legalComments: "none",
  outfile: out,
  logLevel: "warning",
});
const buf = readFileSync(out);
console.log(JSON.stringify({ file: out, bytes: buf.length, gzip: gzipSync(buf).length, brotli: brotliCompressSync(buf).length }));
